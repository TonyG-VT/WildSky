// Capture the shop's public robot preview through its ordinary animation and frame controls.
import { chromium } from 'playwright';
import { mkdir,writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const output=process.argv[2];
if(!output) throw new Error('Pass a local reference folder');
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--use-angle=metal']});
try {
    const page=await browser.newPage({viewport:{width:800,height:850}});
    const shop=await page.request.get('https://mocaponline.com/pages/animviewer/mobility-pro');
    const src=(await shop.text()).match(/<iframe\s+src="(https:\/\/motioncaptureonline.com[^"]+)/)?.[1];
    if (!src) throw new Error('The shop did not supply its public player');
    await page.goto(src,{waitUntil:'domcontentloaded'});
    await page.locator('#playbtnonclick').click();
    await page.getByText('Mobility Animation Packs - MocapOnline.com', {exact:true}).waitFor({timeout:150000});
    await page.locator('#nextbtn').click();
    const title=page.locator('#animationNameText');
    console.log('Loaded',await title.innerText());
    let found=false;
    for(let i=0;i<340;i++){
        const name=await title.innerText();
        if(/(?:^|[^a-z])Walk[ _-]*B[ _-]*Loop(?:$|[^a-z])/i.test(name)){found=true;console.log('Selected',name);break;}
        await page.locator('#nextbtn').click();
        await page.waitForFunction(old=>document.querySelector('#animationNameText')?.textContent?.trim()!==old,name,{timeout:8000});
    }
    if(!found) throw new Error('Backward walk was absent from the public player');
    const slider=page.locator('#animSlider');
    console.log('Slider',await slider.evaluate(e=>[e.min,e.max,e.step,e.value]));
    await page.locator('#playpausebtn').click();
    const max=await slider.evaluate(e=>Number(e.max));
    if(!(max>0))throw new Error('No frame range');
    const frames=37;
    for(let i=0;i<frames;i++){
        await slider.evaluate((e,t)=>{e.value=String(t);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));},i*max/(frames-1));
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        await page.screenshot({path:resolve(output,`frame-${String(i).padStart(3,'0')}.png`),clip:{x:0,y:45,width:800,height:710}});
    }
    await writeFile(resolve(output,'source.json'),JSON.stringify({title:await title.innerText(),shop:shop.url(),frames,sliderMax:max},null,2));
} finally {await browser.close();}
