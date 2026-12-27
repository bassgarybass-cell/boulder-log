/** Classical, model-free matte cleanup. Guidance uses RGB covariance (He et al.). */
import { components } from '../geo/raster'
export const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))

/** Integral-image box mean with clipped windows, O(N) regardless of radius. */
export function boxMean(src: Float32Array, w: number, h: number, radius: number) {
  const stride = w + 1, integral = new Float64Array(stride * (h + 1)), out = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    let sum = 0
    for (let x = 0; x < w; x++) { sum += src[y*w+x]; integral[(y+1)*stride+x+1] = integral[y*stride+x+1]+sum }
  }
  const r = Math.max(0, Math.round(radius))
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0=Math.max(0,x-r), x1=Math.min(w,x+r+1), y0=Math.max(0,y-r), y1=Math.min(h,y+r+1)
    out[y*w+x]=(integral[y1*stride+x1]-integral[y0*stride+x1]-integral[y1*stride+x0]+integral[y0*stride+x0])/((x1-x0)*(y1-y0))
  }
  return out
}

/** RGB guided filter, including chromatic edges with equal luminance. */
export function guidedAlpha(rgb: Float32Array, input: Float32Array, w: number, h: number, r=4, eps=.001) {
  const n=w*h, I=[0,1,2].map(c=>Float32Array.from(input,(_,i)=>rgb[i*3+c]))
  const mean=I.map(a=>boxMean(a,w,h,r)), mp=boxMean(input,w,h,r)
  const covariance=(a:Float32Array,b:Float32Array,ma:Float32Array,mb:Float32Array)=>{
    const v=boxMean(Float32Array.from(a,(v,i)=>v*b[i]),w,h,r)
    for(let i=0;i<n;i++)v[i]-=ma[i]*mb[i]
    return v
  }
  const rr=covariance(I[0],I[0],mean[0],mean[0]), rg=covariance(I[0],I[1],mean[0],mean[1])
  const rb=covariance(I[0],I[2],mean[0],mean[2]), gg=covariance(I[1],I[1],mean[1],mean[1])
  const gb=covariance(I[1],I[2],mean[1],mean[2]), bb=covariance(I[2],I[2],mean[2],mean[2])
  const cov=I.map((v,k)=>covariance(v,input,mean[k],mp)), a=I.map(()=>new Float32Array(n)), b=new Float32Array(n)
  for(let i=0;i<n;i++){
    const R=rr[i]+eps,G=gg[i]+eps,B=bb[i]+eps,RG=rg[i],RB=rb[i],GB=gb[i]
    const A=G*B-GB*GB,D=RB*GB-RG*B,E=RG*GB-RB*G,F=R*B-RB*RB,H=RG*RB-R*GB,J=R*G-RG*RG
    const det=Math.max(1e-12,R*A+RG*D+RB*E), u=cov[0][i],v=cov[1][i],z=cov[2][i]
    a[0][i]=(A*u+D*v+E*z)/det; a[1][i]=(D*u+F*v+H*z)/det; a[2][i]=(E*u+H*v+J*z)/det
    b[i]=mp[i]-a[0][i]*mean[0][i]-a[1][i]*mean[1][i]-a[2][i]*mean[2][i]
  }
  const am=a.map(v=>boxMean(v,w,h,r)), bm=boxMean(b,w,h,r)
  return Float32Array.from(input,(_,i)=>clamp(am[0][i]*I[0][i]+am[1][i]*I[1][i]+am[2][i]*I[2][i]+bm[i]))
}

function resize(src: Float32Array, sw:number, sh:number, w:number,h:number,channels:number) {
  const out=new Float32Array(w*h*channels)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const p=(Math.min(sh-1,Math.floor(y*sh/h))*sw+Math.min(sw-1,Math.floor(x*sw/w)))*channels
    for(let c=0;c<channels;c++)out[(y*w+x)*channels+c]=src[p+c]
  }
  return out
}

/** Serial TypeScript port of PyMatting estimate_foreground_ml (MIT).
 * Germer et al., Fast Multi-Level Foreground Estimation, 2020.
 * Defaults and 2x2 coupled F/B solve follow upstream. See THIRD_PARTY.md. */
export function estimateForegroundML(image:Float32Array, alpha:Float32Array,w0:number,h0:number) {
  let fw=1,fh=1,F=new Float32Array(3),B=new Float32Array(3),nf=1e-5,nb=1e-5
  for(let i=0;i<alpha.length;i++){
    if(alpha[i]>.9){nf++;for(let c=0;c<3;c++)F[c]+=image[i*3+c]}
    if(alpha[i]<.1){nb++;for(let c=0;c<3;c++)B[c]+=image[i*3+c]}
  }
  for(let c=0;c<3;c++){F[c]/=nf;B[c]/=nb}
  const levels=Math.max(1,Math.ceil(Math.log2(Math.max(w0,h0))))
  for(let level=0;level<=levels;level++){
    const w=Math.round(w0**(level/levels)),h=Math.round(h0**(level/levels))
    const im=resize(image,w0,h0,w,h,3),a=resize(alpha,w0,h0,w,h,1)
    F=resize(F,fw,fh,w,h,3); B=resize(B,fw,fh,w,h,3);fw=w;fh=h
    const iterations=w<=32&&h<=32?10:2, bf=new Float64Array(3),bb=new Float64Array(3)
    for(let it=0;it<iterations;it++)for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=y*w+x,af=a[i],ab=1-af,a01=af*ab
      let a00=af*af,a11=ab*ab
      for(let c=0;c<3;c++){bf[c]=af*im[i*3+c];bb[c]=ab*im[i*3+c]}
      for(const j of [y*w+Math.max(0,x-1),y*w+Math.min(w-1,x+1),Math.max(0,y-1)*w+x,Math.min(h-1,y+1)*w+x]){
        const d=1e-5+Math.abs(af-a[j]);a00+=d;a11+=d
        for(let c=0;c<3;c++){bf[c]+=d*F[j*3+c];bb[c]+=d*B[j*3+c]}
      }
      const determinant=a00*a11-a01*a01
      for(let c=0;c<3;c++){
        F[i*3+c]=clamp((a11*bf[c]-a01*bb[c])/determinant)
        B[i*3+c]=clamp((a00*bb[c]-a01*bf[c])/determinant)
      }
    }
  }
  return F
}

export const luminance=(r:number,g:number,b:number)=>.2126*r+.7152*g+.0722*b
export function cleanForeground(f:Float32Array,alpha:Float32Array,kind:'hold'|'volume',neutral:boolean,routeRGB:number[]) {
  const values:number[]=[]
  for(let i=0;i<alpha.length;i++)if(alpha[i]>.9)values.push(luminance(f[i*3],f[i*3+1],f[i*3+2]))
  values.sort((a,b)=>a-b)
  const med=values[values.length>>1]??.5,routeL=luminance(...routeRGB as [number,number,number])
  // Very small exposure correction, applied identically to all RGB channels.
  const gain=clamp((.55/(med+.02))**.12,.94,1.09),out=f.slice()
  for(let i=0;i<alpha.length;i++){
    if(alpha[i]<.003)continue
    let r=f[i*3],g=f[i*3+1],b=f[i*3+2],L=luminance(r,g,b)
    const sat=(Math.max(r,g,b)-Math.min(r,g,b))/Math.max(.01,r,g,b)
    if(!neutral&&kind==='hold'){
      const chalk=clamp((.5-sat)/.5)*clamp((L-med*.8)/.3)*.32
      // Restore some chroma without replacing photographed shading/bolt holes.
      r=r*(1-chalk)+routeRGB[0]*L/Math.max(.02,routeL)*chalk
      g=g*(1-chalk)+routeRGB[1]*L/Math.max(.02,routeL)*chalk
      b=b*(1-chalk)+routeRGB[2]*L/Math.max(.02,routeL)*chalk
    }
    if(kind==='volume'&&!neutral){r=r*.97+L*.03;g=g*.97+L*.03;b=b*.97+L*.03}
    // Compress extreme lighting only mildly, preserving chromatic ratios.
    const target=L*gain+(med-L)*(kind==='volume'?.055:.025),scale=target/Math.max(.015,L)
    out[i*3]=clamp(r*scale);out[i*3+1]=clamp(g*scale);out[i*3+2]=clamp(b*scale)
  }
  return out
}

/** Enforce ownership: the upper layer owns every nonzero coverage pixel.
 * Its existing photographic edge is preserved, with no double-cleaning below. */
export function subtractHolds(volume:Float32Array,holds:Float32Array) {
  return Float32Array.from(volume,(v,i)=>holds[i]>.01?0:v)
}

/** Large neutral islands matching the surrounding wall are openings, not chalk.
 * Keep small marks and bright highlights. This is only used for chromatic objects. */
export function removeWallOpenings(rgb:Float32Array,mask:Float32Array,seed:Uint8Array,w:number,h:number) {
  const vicinity=boxMean(Float32Array.from(seed),w,h,Math.max(3,Math.round(Math.sqrt(seed.reduce((a,b)=>a+b,0))*.09)))
  const samples:number[][]=[[],[],[]]
  for(let i=0;i<seed.length;i++)if(!seed[i]&&vicinity[i]>.02){
    const r=rgb[i*3],g=rgb[i*3+1],b=rgb[i*3+2]
    if(Math.max(r,g,b)-Math.min(r,g,b)>.15)continue
    for(let c=0;c<3;c++)samples[c].push(rgb[i*3+c])
  }
  if(samples[0].length<16)return mask
  const wall=samples.map(v=>v.sort((a,b)=>a-b)[v.length>>1]),candidate=new Uint8Array(w*h)
  for(let i=0;i<seed.length;i++)if(mask[i]>.5){
    const r=rgb[i*3],g=rgb[i*3+1],b=rgb[i*3+2]
    if(Math.max(r,g,b)-Math.min(r,g,b)<.13&&Math.hypot(r-wall[0],g-wall[1],b-wall[2])<.15)candidate[i]=1
  }
  const cc=components(candidate,w,h),area=seed.reduce((a,b)=>a+b,0),out=mask.slice()
  for(let i=0;i<mask.length;i++)if(candidate[i]&&cc.areas[cc.lab[i]]>Math.max(24,area*.025))out[i]=0
  return out
}
