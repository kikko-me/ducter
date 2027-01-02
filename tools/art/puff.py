#!/usr/bin/env python3
"""A flat one-colour mark as a puffy ink-clay object, without an image model (D1313).

The mark's exact silhouette is plumped and its corners rounded, inflated like a cushion (the height
solves a Poisson equation inside the shape), given a little hand-made unevenness, and lit like the
coins' family: one soft key light from the top left, matte. Made for Grok Build's slashed ring.

    python3 tools/art/puff.py <mark.svg> <cut.png>      # needs rsvg-convert, numpy and Pillow
    python3 tools/art/coins.py master <id> <cut.png>    # then as any coin (design/art/LOGOS.md)
"""
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

SVG, OUT = sys.argv[1], sys.argv[2]
T = Path(tempfile.mkdtemp())
N=512; PAD=34
svg=open(SVG).read().replace('currentColor','#000').replace('height="1em"','').replace('width="1em"','')
open(str(T / 'm.svg'),'w').write(svg)
K=4
subprocess.run(['rsvg-convert','-w',str((N-2*PAD)*K),'-h',str((N-2*PAD)*K),str(T / 'm.svg'),'-o',str(T / 'm.png')],check=True)
a=Image.new('L',(N*K,N*K),0); im=Image.open(str(T / 'm.png')).convert('RGBA').split()[3]; a.paste(im,(PAD*K,PAD*K))
# plump it a little and round every corner, as clay is
def soft(a,r,t): return a.filter(ImageFilter.GaussianBlur(r)).point(lambda v:255 if v>t else 0)
fat=a.filter(ImageFilter.GaussianBlur(13*K/2)).point(lambda v:255 if v>62 else 0)
fat=soft(fat,9*K/2,127)
H=N
m=np.asarray(fat.resize((H,H),Image.BOX),float)/255>0.5
# inflate: solve lap(u)=-1 inside, u=0 outside (SOR, checkerboard); height = sqrt(u)
u=np.zeros((H,H)); yy,xx=np.mgrid[:H,:H]; red=((yy+xx)%2==0)&m; blk=((yy+xx)%2==1)&m
w=1.94
for i in range(900):
    for c in (red,blk):
        s=np.zeros_like(u); s[1:-1,1:-1]=(u[:-2,1:-1]+u[2:,1:-1]+u[1:-1,:-2]+u[1:-1,2:]+1)/4
        u[c]+=w*(s[c]-u[c])
h=np.sqrt(np.maximum(u,0)*2)
h=h/h.max()
S=1024
def up(a): return np.asarray(Image.fromarray(a.astype('float32')).resize((S,S),Image.BICUBIC),float)
def gb(a,r):
    n=int(r*3)+1; k=np.exp(-np.arange(-n,n+1)**2/(2*r*r)); k/=k.sum()
    p=np.pad(a,n,mode='edge'); p=np.apply_along_axis(lambda v:np.convolve(v,k,'valid'),0,p); return np.apply_along_axis(lambda v:np.convolve(v,k,'valid'),1,p)
H=up(h); cov=np.asarray(fat.filter(ImageFilter.GaussianBlur(2.2)).resize((S,S),Image.LANCZOS),float)/255
H=gb(H,3)
rng=np.random.default_rng(7)
def noise(r): n=gb(rng.standard_normal((S,S)),r); return n/n.std()
D=92.0  # how thick it is
Z=H*D + 0.50*noise(16)+0.16*noise(6)+0.03*noise(2)   # hand-made unevenness
gy,gx=np.gradient(Z); nz=1/np.sqrt(gx*gx+gy*gy+1); nx,ny=-gx*nz,-gy*nz
L=np.array([-0.50,-0.66,0.56]); L/=np.linalg.norm(L)
dif=np.clip(nx*L[0]+ny*L[1]+nz*L[2],0,1)
sky=0.5-0.5*ny           # light from above
V=np.array([0,0,1.]); hv=(L+V)/np.linalg.norm(L+V); sp=np.clip(nx*hv[0]+ny*hv[1]+nz*hv[2],0,1)**9   # broad, velvety
ao=np.clip(1-0.9*(gb(H,26)-H),0.55,1)
v=0.050+0.082*dif**1.2+0.045*sky+0.085*sp; v*=ao*(0.62+0.38*np.clip(nz*1.9,0,1))
v*=1+0.018*noise(1.2)+0.03*noise(40)
warm=np.array([1.03,1.0,1.0]); cool=np.array([0.97,1.0,1.07]); t=np.clip((v-0.09)/0.14,0,1)[...,None]
lin=v[...,None]*(cool*(1-t)+warm*t)
rgb=np.clip(lin,0,1)**(1/1.55)
out=np.dstack([rgb,np.clip(cov,0,1)]); Image.fromarray((out*255).round().astype('uint8'),'RGBA').save(OUT)
