// Developer art review, using the exact same draw function and canvas as the game.
import { chromium } from 'playwright-core'
import { writeFile, mkdir } from 'node:fs/promises'
const browser=await chromium.launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:process.env.BROWSER_CHANNEL||'chrome'})})
try{
  const page=await browser.newPage()
  await page.goto(process.env.DEV_URL||'http://localhost:5173/')
  await mkdir('captures',{recursive:true})
  const sheets=await page.evaluate(async()=>{
    const {body}=await import('/game/art/athlete.ts')
    const cast=['make','jonna','tuula','tiina','kalle','lifter','fan','phone','mirror','pena']
    const before=new Image(); before.src='/captures/17-cast-before.png';await before.decode()
    await document.fonts.ready
    function sheet(width,height){
      const cv=document.createElement('canvas');cv.width=width;cv.height=height
      const c=cv.getContext('2d');c.fillStyle='#e8dac2';c.fillRect(0,0,width,height)
      c.fillStyle='#153b34';c.font='bold 24px Barlow Condensed, sans-serif';return c
    }
    const all=sheet(1280,864), compare=sheet(1280,780), action=sheet(1536,870)
    const lineup=sheet(1440,784)
    lineup.fillStyle='#f9f8f5';lineup.fillRect(0,0,1440,784)
    const names=['Raudo','Jonna','Tuula','Tiina','Kalle','Nostaja','Tsemppari','Puhelinsoturi','Peilikaveri','Protsku-Pena']
    lineup.fillStyle='#28272c';lineup.textAlign='center';lineup.font='bold 19px Barlow Condensed, sans-serif'
    const moments=['roar','flex','idle','idle','walk','idle','idle','phone','flex','idle']
    compare.fillText('01    /    First pass',24,34);compare.drawImage(before,0,0,1280,216,0,42,1280,216)
    compare.fillText('02    /    Revised cast',24,301);compare.fillText('03    /    In motion',24,554)
    const moves=['flex','curl','squat','raise','walk']
    cast.forEach((id,i)=>{
      const x=(i%5)*256, y=i<5?0:216
      const stand=body(id,'idle',0,0)
      all.drawImage(stand,x,y);all.drawImage(body(id,'flex',2,0),x,y+432)
      const center=(i%5+.5)*288, top=i>=5?392:0
      lineup.drawImage(body(id,moments[i],i===0?2:i===4?.5:0,0,5),center-204.8,top,409.6,345.6)
      lineup.fillText(names[i].toUpperCase(),center,top+371)
      if(i>=5)return
      compare.drawImage(stand,x,306);compare.drawImage(body(id,moves[i],i===4?0:2,0),x,558)
    })
    const rows=[['make','flex'],['tiina','curl'],['jonna','raise'],['tuula','overhead'],['lifter','snatch']]
    rows.forEach(([id,move],row)=>{
      for(let i=0;i<8;i++)action.drawImage(body(id,move,i/2,0),192*i,174*row,192,162)
    })
    return [compare,all,action,lineup].map(c=>c.canvas.toDataURL().split(',')[1])
  })
  // The check alone must not replace the approved reference sheets (captures 18–31).
  const check=process.argv.includes('--check'), idleOnly=process.argv.includes('--idle')
  // Idle fidgets: one row per actor, columns = pose × keys 0–3 plus the 3.5 wrap frame.
  // `--idle` writes only this sheet (plus larger per-pose review crops when REVIEW_DIR is set).
  if(!check||idleOnly||process.argv.includes('--sheets')){
    const idle=await page.evaluate(async(review)=>{
      const {body}=await import('/game/art/athlete.ts')
      const {idlePoses}=await import('/game/art/sprites/pose.ts')
      const cast=['make','jonna','tuula','tiina','kalle','lifter','fan','phone','mirror','pena']
      const poses=idlePoses.filter(p=>p!=='flex'), frames=[0,1,2,3,3.5]
      const cw=96, ch=81, top=34, left=8
      const cv=document.createElement('canvas');cv.width=left+poses.length*frames.length*cw;cv.height=top+cast.length*ch
      const c=cv.getContext('2d');c.fillStyle='#f4efe6';c.fillRect(0,0,cv.width,cv.height)
      await document.fonts.ready
      c.fillStyle='#28272c';c.font='bold 17px Barlow Condensed, sans-serif'
      poses.forEach((pose,p)=>{
        const x=left+p*frames.length*cw
        if(p%2){c.fillStyle='#ebe4d8';c.fillRect(x,top,frames.length*cw,cast.length*ch);c.fillStyle='#28272c'}
        c.fillText(pose.toUpperCase(),x+6,22)
      })
      cast.forEach((id,row)=>poses.forEach((pose,p)=>frames.forEach((frame,k)=>{
        const img=body(id,pose,frame,row%4===3?2:0)
        c.drawImage(img,left+(p*frames.length+k)*cw,top+row*ch,cw,ch);img.width=0
      })))
      const out={sheet:cv.toDataURL().split(',')[1],review:[]}
      if(review){
        // Full-resolution review: per pose, five actors per image, frames 0–3 and 3.5.
        const only=review.poses?review.poses.split(','):poses
        const groups=review.ids?[review.ids.split(',')]:[cast.slice(0,5),cast.slice(5)], res=review.res||2
        const keys=review.frames?review.frames.split(',').map(Number):frames
        for(const pose of only)for(const [half,ids] of groups.entries()){
          const rv=document.createElement('canvas');rv.width=keys.length*128*res;rv.height=ids.length*108*res
          const r=rv.getContext('2d');r.fillStyle='#f4efe6';r.fillRect(0,0,rv.width,rv.height)
          ids.forEach((id,row)=>keys.forEach((frame,k)=>{
            const img=body(id,pose,frame,review.fatigue??(row===3?2:0),res)
            r.drawImage(img,k*128*res,row*108*res);img.width=0
          }))
          out.review.push([`${pose}-${half}`,rv.toDataURL().split(',')[1]])
        }
      }
      return out
    },process.env.REVIEW_DIR?{poses:process.env.REVIEW_POSES,ids:process.env.REVIEW_IDS,res:+(process.env.REVIEW_RES||0),frames:process.env.REVIEW_FRAMES,fatigue:process.env.REVIEW_FATIGUE?+process.env.REVIEW_FATIGUE:undefined}:null)
    await writeFile('captures/41-idle-poses.png',Buffer.from(idle.sheet,'base64'))
    if(process.env.REVIEW_DIR){
      await mkdir(process.env.REVIEW_DIR,{recursive:true})
      for(const [name,data] of idle.review)await writeFile(`${process.env.REVIEW_DIR}/${name}.png`,Buffer.from(data,'base64'))
    }
  }
  if(!idleOnly&&(!check||process.argv.includes('--sheets')))for(const [index,name] of ['18-athlete-comparison','19-full-cast','20-arm-study','29-gym-regulars'].entries()){
    await writeFile(`captures/${name}.png`,Buffer.from(sheets[index],'base64'))
  }
  if(check){
    const result=await page.evaluate(async()=>{
      const {body}=await import('/game/art/athlete.ts')
      const {idlePoses}=await import('/game/art/sprites/pose.ts')
      const canvas=document.createElement('canvas');canvas.width=256;canvas.height=216
      const ctx=canvas.getContext('2d',{willReadFrequently:true})
      let count=0;const clipped=[]
      const poses=['idle','walk','flex','roar','phone','shake','down','squat','deadlift','snatch','jerk','bench','press','extension','curl','overhead','raise','row','twist','crunch',...idlePoses.filter(p=>p!=='flex')]
      for(const id of ['make','jonna','tuula','tiina','kalle','lifter','fan','phone','mirror','pena']){
        for(const pose of poses)for(let frame=0;frame<4;frame+=.5)for(const fatigue of [0,1,2,3]){
          const img=body(id,pose,frame,fatigue)
          ctx.clearRect(0,0,256,216);ctx.drawImage(img,0,0);count++
          const pixels=ctx.getImageData(0,0,256,216).data
          const solid=(x,y)=>pixels[(y*256+x)*4+3]>120
          for(let n=0;n<256;n++)if(solid(n,0)||solid(n,215)||(n<216&&(solid(0,n)||solid(255,n)))){
            clipped.push([id,pose,frame,fatigue,n,solid(n,0)?'top':solid(n,215)?'bottom':'side']);break
          }
          img.width=0
        }
      }
      return {count,clipped:clipped.length,examples:clipped.slice(0,10),poses:[...new Set(clipped.map(c=>c[1]))]}
    })
    console.log(result);if(result.clipped)process.exitCode=1
  }
}finally{await browser.close()}
