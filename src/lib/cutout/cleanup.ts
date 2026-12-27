/** Guided image filtering (He et al., ECCV 2010), and multilevel foreground
 * estimation adapted from PyMatting (MIT; licence in cutout/licenses). */
const clamp = (v: number) => Math.max(0,Math.min(1,v))
export function boxMean(p: Float32Array, w: number, h: number, r: number) {
  const s=w+1,integral=new Float64Array(s*(h+1)),out=new Float32Array(p.length)
  for(let y=0;y<h;y++) {
    let sum=0
    for(let x=0;x<w;x++){sum+=p[y*w+x];integral[(y+1)*s+x+1]=integral[y*s+x+1]+sum}
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    const x0=Math.max(0,x-r),x1=Math.min(w,x+r+1),y0=Math.max(0,y-r),y1=Math.min(h,y+r+1)
    out[y*w+x]=(integral[y1*s+x1]-integral[y0*s+x1]-integral[y1*s+x0]+integral[y0*s+x0])/((x1-x0)*(y1-y0))
  }
  return out
}
/** Three scalar guided filters averaged: chromatic edges remain visible even at
 * equal luminance. This is not the full RGB covariance variant of He et al. */
export function guidedAlpha(rgba: Uint8ClampedArray, mask: Float32Array, w: number, h: number, r=3) {
  const mp=boxMean(mask,w,h,r),out=new Float32Array(mask.length)
  for(let c=0;c<3;c++) {
    const I=Float32Array.from(mask,(_,i)=>rgba[i*4+c]/255),mi=boxMean(I,w,h,r)
    const ii=boxMean(I.map(v=>v*v),w,h,r),ip=boxMean(I.map((v,i)=>v*mask[i]),w,h,r)
    const a=I.map((_,i)=>(ip[i]-mi[i]*mp[i])/(Math.max(0,ii[i]-mi[i]*mi[i])+.001))
    const b=I.map((_,i)=>mp[i]-a[i]*mi[i]),ma=boxMean(a,w,h,r),mb=boxMean(b,w,h,r)
    for(let i=0;i<out.length;i++)out[i]+=(ma[i]*I[i]+mb[i])/3
  }
  // Compact support avoids a grey feather halo; preserve confident interiors.
  return out.map((v,i)=>mp[i]===0?0:mp[i]===1?1:clamp((v-.08)/.84))
}
/** Coarse-to-fine regularized solution of I = alpha F + (1-alpha) B.
 * Sequential Gauss-Seidel; nearest resampling; upstream defaults for weights. */
export function estimateForeground(rgba: Uint8ClampedArray, alpha: Float32Array, w0: number, h0: number) {
  const n=alpha.length,means=new Float64Array(6),counts=[0,0]
  for(let i=0;i<n;i++)for(let k=0;k<2;k++)if(k===0?alpha[i]>.9:alpha[i]<.1) {
    counts[k]++;for(let c=0;c<3;c++)means[k*3+c]+=rgba[i*4+c]/255
  }
  let F=Float32Array.from(means.slice(0,3),v=>v/Math.max(1,counts[0]))
  let B=Float32Array.from(means.slice(3),v=>v/Math.max(1,counts[1])),pw=1,ph=1
  const levels=Math.max(1,Math.ceil(Math.log2(Math.max(w0,h0))))
  for(let level=0;level<=levels;level++) {
    const w=Math.round(w0**(level/levels)),h=Math.round(h0**(level/levels))
    const f=new Float32Array(w*h*3),b=new Float32Array(w*h*3),a=new Float32Array(w*h),im=new Float32Array(w*h*3)
    for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
      const i=y*w+x,old=(Math.min(ph-1,Math.floor(y*ph/h))*pw+Math.min(pw-1,Math.floor(x*pw/w)))*3
      const src=Math.min(h0-1,Math.floor(y*h0/h))*w0+Math.min(w0-1,Math.floor(x*w0/w))
      a[i]=alpha[src]
      for(let c=0;c<3;c++){f[i*3+c]=F[old+c];b[i*3+c]=B[old+c];im[i*3+c]=rgba[src*4+c]/255}
    }
    const iterations=Math.max(w,h)<=32?10:2
    for(let it=0;it<iterations;it++)for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
      const i=y*w+x,A=a[i],Z=1-A,ab=A*Z
      let aa=A*A,bb=Z*Z
      const neighbors=[y*w+Math.max(0,x-1),y*w+Math.min(w-1,x+1),Math.max(0,y-1)*w+x,Math.min(h-1,y+1)*w+x]
      const weights=neighbors.map(j=>.001+Math.abs(A-a[j]))
      for(const weight of weights){aa+=weight;bb+=weight}
      const inv=1/(aa*bb-ab*ab)
      for(let c=0;c<3;c++) {
        let u=A*im[i*3+c],v=Z*im[i*3+c]
        for(let j=0;j<4;j++){u+=weights[j]*f[neighbors[j]*3+c];v+=weights[j]*b[neighbors[j]*3+c]}
        f[i*3+c]=clamp((bb*u-ab*v)*inv);b[i*3+c]=clamp((aa*v-ab*u)*inv)
      }
    }
    F=f;B=b;pw=w;ph=h
  }
  return F
}
export function cleanPixels(rgba: Uint8ClampedArray, alpha: Float32Array, w: number, h: number, routeRgb: number[], neutral: Uint8Array, localForeground?:Float32Array) {
  const F=localForeground??estimateForeground(rgba,alpha,w,h),out=new Uint8ClampedArray(rgba.length)
  const luminance=(r:number,g:number,b:number)=>.2126*r+.7152*g+.0722*b
  const routeL=Math.max(.05,luminance(...routeRgb as [number,number,number]))
  for(let i=0;i<alpha.length;i++)if(alpha[i]>0) {
    // Keep opaque original pixels; only use estimated F in the unknown band.
    let rgb=[0,1,2].map(c=>localForeground?F[i*3+c]:alpha[i]>.98?rgba[i*4+c]/255:F[i*3+c])
    const l=luminance(...rgb as [number,number,number]),max=Math.max(...rgb),min=Math.min(...rgb)
    const sat=(max-min)/Math.max(.01,max)
    const chalk=neutral[i]?0:Math.min(.28,Math.max(0,(.34-sat)*.9))*Math.max(0,Math.min(1,(l-.45)/.3))
    rgb=rgb.map((v,c)=>v*(1-chalk)+Math.min(1,routeRgb[c]*l/routeL)*chalk)
    const gain=Math.min(1.06,Math.max(.96,1+(.48-l)*.09))
    // Uniform channel gain preserves hue and depth, except saturated clipping.
    for(let c=0;c<3;c++)out[i*4+c]=Math.round(clamp(rgb[c]*gain)*255)
    out[i*4+3]=Math.round(alpha[i]*255)
  }
  return out
}
