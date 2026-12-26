//! Kwadrat: pick a square of the real world and play it as a SimCity 2000 city.
#![cfg_attr(target_os = "macos", allow(unreachable_code))]
use kwadrat::server;

fn main() {
    let address = match server::start(server::data_folder()) {
        Ok(address) => address,
        Err(problem) => {
            eprintln!("error: {problem}");
            std::process::exit(1);
        }
    };
    // with --browser, or on other systems, the page opens in a browser
    if cfg!(not(target_os = "macos")) || std::env::args().any(|a| a == "--browser") {
        println!("{address}");
        loop {
            std::thread::park();
        }
    }
    #[cfg(target_os = "macos")]
    window(&address);
}

#[cfg(target_os = "macos")]
fn window(address: &str) {
    use muda::{Menu, PredefinedMenuItem, Submenu};
    use tao::dpi::LogicalSize;
    use tao::event::{Event, WindowEvent};
    use tao::event_loop::{ControlFlow, EventLoop};
    use tao::window::WindowBuilder;
    use wry::WebViewBuilder;

    let events = EventLoop::new();
    let window = WindowBuilder::new()
        .with_title("Kwadrat")
        .with_inner_size(LogicalSize::new(1280.0, 820.0))
        .with_min_inner_size(LogicalSize::new(820.0, 600.0))
        .build(&events)
        .expect("a window");
    // without this menu, copy and paste do not work in the text fields
    let menu = Menu::new();
    let app = Submenu::with_items("Kwadrat", true, &[&PredefinedMenuItem::hide(None), &PredefinedMenuItem::separator(), &PredefinedMenuItem::quit(None)]);
    let edit = Submenu::with_items(
        "Edycja",
        true,
        &[
            &PredefinedMenuItem::undo(None),
            &PredefinedMenuItem::redo(None),
            &PredefinedMenuItem::separator(),
            &PredefinedMenuItem::cut(None),
            &PredefinedMenuItem::copy(None),
            &PredefinedMenuItem::paste(None),
            &PredefinedMenuItem::select_all(None),
        ],
    );
    let view = Submenu::with_items("Okno", true, &[&PredefinedMenuItem::minimize(None), &PredefinedMenuItem::fullscreen(None)]);
    for part in [app, edit, view] {
        let _ = menu.append(&part.expect("a menu"));
    }
    menu.init_for_nsapp();
    let page = WebViewBuilder::new().with_url(address).with_accept_first_mouse(true).build(&window).expect("a page");
    events.run(move |event, _, flow| {
        let _ = (&page, &menu);
        *flow = ControlFlow::Wait;
        if let Event::WindowEvent { event: WindowEvent::CloseRequested, .. } = event {
            *flow = ControlFlow::Exit;
        }
    });
}
