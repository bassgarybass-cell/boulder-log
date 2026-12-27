import fs from 'node:fs'
import { createHash } from 'node:crypto'
const manifest=JSON.parse(fs.readFileSync('cutout/models.json'))
const dir='.cutout-cache/slimsam';fs.mkdirSync(dir,{recursive:true})
for(const [file,info] of Object.entries(manifest.files)) {
  const local=dir+'/'+file
  const bytes=fs.existsSync(local)?fs.readFileSync(local):Buffer.from(await (await fetch(
    `https://huggingface.co/${manifest.model}/resolve/${manifest.revision}/${file.endsWith('.onnx')?'onnx/':''}${file}`)).arrayBuffer())
  if(bytes.length!==info.bytes||createHash('sha256').update(bytes).digest('hex')!==info.sha256)throw new Error('Model digest mismatch: '+file)
  fs.writeFileSync(local,bytes);console.log('Verified',file,bytes.length,'bytes')
}
