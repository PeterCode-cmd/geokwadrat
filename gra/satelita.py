#!/usr/bin/env python3
"""Fetches for every place of the lists a satellite picture (Sentinel-2 cloudless 2016 by EOX, CC BY 4.0)
and the mean height of the buildings (WSF 3D by DLR, CC BY 4.0): `satelita.py <list> <cache>`."""
import json, math, pathlib, sys, urllib.request, concurrent.futures as cf
rows = [l.split('|') for l in open(sys.argv[1]) if '|' in l and l[0] != '#']
cache = pathlib.Path(sys.argv[2]); R = 1780.0
def box(lat, lon):
    dy, dx = R / 111_250, R / (111_320 * math.cos(math.radians(lat)))
    return lon - dx, lat - dy, lon + dx, lat + dy
def name(r): return f"{float(r[1]):.4f}_{float(r[2]):.4f}"
def picture(r):
    f = cache / 'sat' / (name(r) + '.jpg')
    if f.exists(): return
    b = box(float(r[1]), float(r[2]))
    u = 'https://tiles.maps.eox.at/wms?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=s2cloudless&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326&WIDTH=356&HEIGHT=356&BBOX=' + ','.join(f'{x:.7f}' for x in b)
    err = 'no jpeg'
    for k in range(4):
        try:
            d = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Geokwadrat (geokwadrat.pl)'}), timeout=60).read()
            if d[:2] == b'\xff\xd8': f.write_bytes(d); return
            if d[:4] == b'\x89PNG':
                import io; from PIL import Image
                Image.open(io.BytesIO(d)).convert('RGB').save(f, quality=92); return
            err = d[:150]; import time; time.sleep(3)
        except Exception as e: err = e
    print('no picture', r[0], err)
def heights():
    import rasterio
    from rasterio.windows import from_bounds
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_CHUNK_SIZE=65536, GDAL_HTTP_MAX_RETRY=4, GDAL_HTTP_RETRY_DELAY=2, VSI_CACHE=True, VSI_CACHE_SIZE=200_000_000):
        with rasterio.open('/vsicurl/https://download.geoservice.dlr.de/WSF3D/files/global/WSF3D_V02_BuildingHeight.tif') as src:
            print(src.profile, src.scales, flush=True)
            for k, r in enumerate(rows):
                f = cache / 'wys' / (name(r) + '.json')
                if f.exists(): continue
                b = box(float(r[1]), float(r[2]))
                try: a = src.read(1, window=from_bounds(*b, src.transform), out_shape=(40, 40), boundless=True, fill_value=0)
                except Exception as e: print('no heights', r[0], e, flush=True); continue
                f.write_text(json.dumps([round(float(v) * 0.1, 1) for v in a.flatten()]))
                if k % 60 == 0: print(k, r[0], a.max(), flush=True)
with cf.ThreadPoolExecutor(5) as ex:
    h = ex.submit(heights); list(ex.map(picture, rows)); h.result()
