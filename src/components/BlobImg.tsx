import { useEffect, useState, type ImgHTMLAttributes } from 'react'

export default function BlobImg({ blob, ...rest }: { blob?: Blob } & ImgHTMLAttributes<HTMLImageElement>) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!blob) return
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return url ? <img src={url} draggable={false} alt="" {...rest} /> : <div className={rest.className} />
}
