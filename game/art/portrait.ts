import type { Id } from '../../shared/types'
import { drawAthlete } from './athlete'

// Frame each portrait in the same logical coordinates as the on-floor figure.
// Render the paths straight into the crop so the cards don't magnify sprite pixels.
const crops: Record<Id,[number,number,number]> = {
  jonna: [-1,17,29], make: [-1,19.5,32], tuula: [1,14,32], kalle: [2,16,29],
}
export function portrait(id: Id): HTMLCanvasElement {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=384
  const c=canvas.getContext('2d')!
  const [x,top,size]=crops[id]
  c.scale(canvas.width/size,canvas.height/size)
  c.translate(size/2-x,-top)
  c.lineJoin='round';c.lineCap='round'
  drawAthlete(c,id,id==='make'?'roar':'idle',id==='make'?2:0,0)
  return canvas
}
