import sys;sys.path.insert(0,'/tmp')
from teren import grid
import numpy as np
np.save('/tmp/dem6.npy',grid(6,0,64,7,45,1));print('ok')
