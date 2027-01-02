import { CLASSES } from "./classes.js";
import { createBenchmark } from "./benchmark.mjs";
const benchmarkEnabled=new URLSearchParams(location.search).get("benchmark")==="1";
let benchmark=null, benchmarkBackend=null;
const $=id=>document.getElementById(id);
const video=$("video"), image=$("image"), overlay=$("overlay"),ctx=overlay.getContext("2d");
const translations={
en:{workspace:"Webcam",local:"On-device",star:"Star",title:"See what your camera sees.",subtitle:"Real-time object detection, directly in your browser.",standby:"Standby",example:"Example output",startTitle:"Start detecting.",startDesc:"Use your camera or test an image. No video is uploaded.",start:"Start camera",demo:"Try sample",upload:"Upload image",stop:"Stop",flip:"Flip camera",snap:"Snapshot ↓",fps:"Detection FPS",fpsNote:"Updates / second",latency:"Processing latency",latencyNote:"Worker processing",objects:"Objects detected",objectsNote:"Current frame",settings:"Detection settings",modelLabel:"Select model",fastDesc:"80 classes · ~13 MB",fastNote:"Best for real-time speed",fullDesc:"Up to 1,500 classes · ~67 MB",fullNote:"Expanded vocabulary",confidence:"Confidence threshold",face:"Optional face-based label guesses",faceNote:"May be inaccurate; loads a separate model.",engine:"Engine",state:"Model status",detections:"Detections",empty:"No detections yet.",footer:"No server-side video processing. Model files are downloaded to your device.",loading:"Downloading model…",preparing:"Preparing model…",ready:"Ready",error:"Model error",cameraError:"Camera unavailable. Check browser permission or try an image.",imageError:"Could not open image.",live:"LIVE CAMERA",photo:"IMAGE TEST",preview:"PREVIEW",sample:"DEMO SAMPLE",faceError:"Face model unavailable",working:"Opening camera…",fullScreenError:"Fullscreen is unavailable."},
uz:{workspace:"Kamera",local:"Qurilmada",star:"Yulduz",title:"Kamerangiz nimani ko‘ryapti?",subtitle:"Brauzerda real vaqt rejimida obyektlarni aniqlash.",standby:"Kutmoqda",example:"Namuna natijasi",startTitle:"Aniqlashni boshlang.",startDesc:"Kamerani yoqing yoki rasm sinang. Video yuborilmaydi.",start:"Kamerani yoqish",demo:"Namunani sinash",upload:"Rasm yuklash",stop:"To‘xtatish",flip:"Kamerani almashtirish",snap:"Rasm olish ↓",fps:"Aniqlash FPS",fpsNote:"Yangilanish / soniya",latency:"Ishlov vaqti",latencyNote:"Worker ishlov vaqti",objects:"Aniqlangan obyekt",objectsNote:"Joriy kadr",settings:"Aniqlash sozlamalari",modelLabel:"Modelni tanlang",fastDesc:"80 klass · ~13 MB",fastNote:"Yuqori tezlik uchun",fullDesc:"1500 tagacha klass · ~67 MB",fullNote:"Kengaytirilgan ro‘yxat",confidence:"Ishonchlilik chegarasi",face:"Yuz bo‘yicha ixtiyoriy taxmin",faceNote:"Xato bo‘lishi mumkin; alohida model yuklanadi.",engine:"Dvigatel",state:"Model holati",detections:"Aniqlanganlar",empty:"Hozircha obyekt yo‘q.",footer:"Video serverda ishlanmaydi. Model fayllari qurilmaga yuklanadi.",loading:"Model yuklanmoqda…",preparing:"Model tayyorlanmoqda…",ready:"Tayyor",error:"Model xatosi",cameraError:"Kamera ochilmadi. Ruxsatni tekshiring yoki rasm sinang.",imageError:"Rasm ochilmadi.",live:"JONLI KAMERA",photo:"RASM SINOVI",preview:"NAMUNA",sample:"DEMO NAMUNA",faceError:"Yuz modeli yuklanmadi",working:"Kamera ochilmoqda…",fullScreenError:"To‘liq ekran mavjud emas."}};
let lang=localStorage.getItem("yolo-language")==="uz"?"uz":"en",mode="fast",source=null,worker=null,ready=false,busy=false,last=null,mirrored=false,facing="user",fps=0,lastTime=0,phase="standby",progress=null,objectURL=null,generation=0,needsFrame=false,faceError=false;
const t=k=>translations[lang][k]||k;
const colors=["#a8f46e","#5fd3bc","#ffb15c","#8fb8ff","#d7a3ff","#ff8a70"];
function nameOf(b){return b.gender?(lang==="en"?(b.gender==="erkak"?"male (guess)":"female (guess)"):b.gender):CLASSES[b.cls]??String(b.cls)}
function setPhase(p){phase=p;renderStatus()}
function renderStatus(){
  $("seen").textContent=t(phase)+(faceError?" · "+t("faceError"):"");
  $("loading").hidden=!["loading","preparing"].includes(phase);
  $("loadingText").textContent=t(phase)+(phase==="loading"&&progress!==null?" "+Math.round(progress*100)+"%":"");
  if(progress!==null&&phase==="loading")$("progress").value=progress*100;else $("progress").removeAttribute("value");
  $("feedLabel").textContent=t(source==="camera"?"live":source==="sample"?"sample":source==="image"?"photo":"preview");
  $("sourceBadge").textContent=t(source==="camera"?"live":source==="sample"?"sample":source==="image"?"photo":"standby");
}
function language(){document.documentElement.lang=lang;$("lang").textContent=lang==="en"?"UZ":"EN";document.querySelectorAll("[data-t]").forEach(e=>e.textContent=t(e.dataset.t));renderStatus();renderResults();draw()}
$("lang").onclick=()=>{lang=lang==="en"?"uz":"en";localStorage.setItem("yolo-language",lang);language()};
function showError(message){$("message").textContent=message;$("message").hidden=false}
function clearError(){$("message").hidden=true}
function resetMetrics(){last=null;fps=0;lastTime=0;$("fps").textContent=$("latency").textContent=$("count").textContent="—";renderResults();draw()}
function renderResults(){
  const list=$("list");list.replaceChildren();const map=new Map();
  for(const b of last?.boxes??[]){const name=nameOf(b),v=map.get(name)||{n:0,score:0};v.n++;v.score=Math.max(v.score,b.genderScore??b.score);map.set(name,v)}
  $("unique").textContent=map.size;
  if(!map.size){const li=document.createElement("li");li.className="empty";li.textContent=t("empty");list.append(li);return}
  for(const [name,v] of [...map].sort((a,b)=>b[1].score-a[1].score)){const li=document.createElement("li"),title=document.createElement("span"),val=document.createElement("span");title.className="det-name";val.className="det-value";title.textContent=name+(v.n>1?" ×"+v.n:"");val.textContent=Math.round(v.score*100)+"%";li.append(title,val);list.append(li)}
}
function stopWorker(){worker?.terminate();worker=null;ready=busy=false}
function stopMedia(){video.srcObject?.getTracks().forEach(x=>x.stop());video.srcObject=null;video.hidden=true;image.hidden=true;if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null}image.removeAttribute("src")}
function stop(){generation++;stopWorker();stopMedia();source=null;needsFrame=false;faceError=false;progress=null;mirrored=false;$("intro").hidden=false;$("bar").hidden=true;$("start").disabled=$("demo").disabled=$("upload").disabled=false;$("engine").textContent="—";clearError();resetMetrics();setPhase("standby")}
function active(kind){source=kind;$("intro").hidden=true;$("bar").hidden=false;$("flip").hidden=kind!=="camera";startWorker()}
async function openCamera(){
  if(!navigator.mediaDevices?.getUserMedia)throw Error("getUserMedia unavailable");
  const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:facing,width:{ideal:1280},height:{ideal:720}}});return stream
}
async function startCamera(){
  stop();const id=generation;$("start").disabled=true;clearError();setPhase("working");
  try{const stream=await openCamera();if(id!==generation){stream.getTracks().forEach(x=>x.stop());return}video.srcObject=stream;mirrored=(stream.getVideoTracks()[0].getSettings().facingMode??facing)==="user";video.classList.toggle("mirror",mirrored);video.hidden=false;await video.play();if(id!==generation)return;active("camera");navigator.mediaDevices.enumerateDevices().then(devices=>{if(id===generation&&source==="camera")$("flip").hidden=devices.filter(x=>x.kind==="videoinput").length<2}).catch(()=>{})}
  catch(e){if(id!==generation)return;stop();showError(t("cameraError")+" ("+e.name+")")}
}
$("start").onclick=startCamera;
async function startImage(url,isSample=false){stop();const id=generation;objectURL=isSample?null:url;mirrored=false;image.src=url;try{await image.decode();if(id!==generation)return;image.hidden=false;active(isSample?"sample":"image")}catch(e){if(id===generation){stop();showError(t("imageError"))}}}
$("demo").onclick=()=>startImage("sample.jpg",true);
$("upload").onclick=()=>$("file").click();
$("file").onchange=()=>{const f=$("file").files[0];if(f)startImage(URL.createObjectURL(f));$("file").value=""};
$("stop").onclick=stop;
$("flip").onclick=()=>{facing=facing==="user"?"environment":"user";startCamera()};
function selectMode(next){if(next===mode)return;mode=next;for(const x of ["fast","full"]){$(x).classList.toggle("selected",x===mode);$(x).setAttribute("aria-pressed",String(x===mode))}if(source)startWorker()}
$("fast").onclick=()=>selectMode("fast");$("full").onclick=()=>selectMode("full");$("face").onchange=()=>{if(source)startWorker()};
function startWorker(){
  benchmark=benchmarkEnabled?createBenchmark():null; benchmarkBackend=null;
  stopWorker();clearError();resetMetrics();faceError=false;progress=null;$("engine").textContent="—";setPhase("loading");needsFrame=true;
  const current=new Worker("./worker.js?v=3",{type:"module"});worker=current;
  current.onmessage=({data})=>{if(current!==worker)return;
    if(data.type==="progress"){progress=data.value;renderStatus()}
    else if(data.type==="preparing")setPhase("preparing");
    else if(data.type==="ready"){benchmarkBackend=data.backend;ready=true;$("engine").textContent=data.backend==="webgpu"?"WebGPU":"CPU / WASM";setPhase("ready")}
    else if(data.type==="noGender"){faceError=true;renderStatus()}
    else if(data.type==="result"){busy=false;last=data;const now=performance.now();if(source==="camera"&&benchmark){const report=benchmark.record(data.ms,now);if(report)console.info("[YOLO local benchmark]",{...report,mode,backend:benchmarkBackend,width:data.width,height:data.height,warmup_frames:10});}if(source==="camera"&&lastTime){const n=1000/(now-lastTime);fps=fps?fps*.85+n*.15:n}lastTime=now;$("fps").textContent=source==="camera"&&fps?fps.toFixed(1):"—";$("latency").textContent=Number.isFinite(data.ms)?Math.round(data.ms)+" ms":"—";$("count").textContent=data.boxes.length;renderResults();draw()}
    else if(data.type==="error"){stopWorker();setPhase("error");showError(data.message)}
  };
  current.onerror=e=>{if(current===worker){stopWorker();setPhase("error");showError(e.message||t("error"))}};
  current.postMessage({type:"init",backend:new URLSearchParams(location.search).get("backend"),mode,face:$("face").checked});
}
function drawBoxes(c,boxes,v,mirror){
  c.font="600 "+v.font+"px system-ui";c.textBaseline="middle";
  for(const b of boxes){const w=(b.x2-b.x1)*v.scale,h=(b.y2-b.y1)*v.scale,x=v.x+(mirror?v.width-b.x2*v.scale:b.x1*v.scale),y=v.y+b.y1*v.scale;const col=colors[b.cls%colors.length];c.strokeStyle=c.fillStyle=col;c.lineWidth=Math.max(1.5,v.font/7);c.strokeRect(x,y,w,h);const label=nameOf(b)+" "+Math.round((b.genderScore??b.score)*100)+"%",lh=v.font*1.6,lw=Math.min(v.width,c.measureText(label).width+v.font),lx=Math.max(v.x,Math.min(x,v.x+v.width-lw)),ly=Math.max(v.y,y-lh);c.fillRect(lx,ly,lw,lh);c.fillStyle="#0b0d10";c.fillText(label,lx+v.font/2,ly+lh/2,Math.max(0,lw-v.font))}
}
function draw(){const dpr=window.devicePixelRatio||1,W=overlay.clientWidth,H=overlay.clientHeight,w=Math.round(W*dpr),h=Math.round(H*dpr);if(overlay.width!==w||overlay.height!==h){overlay.width=w;overlay.height=h}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);if(!last)return;const scale=Math.min(W/last.width,H/last.height),width=last.width*scale;drawBoxes(ctx,last.boxes,{scale,width,x:(W-width)/2,y:(H-last.height*scale)/2,font:Math.max(11,Math.min(15,W/36))},mirrored)}
async function loop(){if(source&&ready&&!busy&&!document.hidden&&(source==="camera"?video.readyState>=2&&video.videoWidth:needsFrame&&image.naturalWidth)){busy=true;needsFrame=false;const current=worker;try{const bitmap=await createImageBitmap(source==="camera"?video:image);if(current!==worker)bitmap.close();else current.postMessage({type:"detect",bitmap,conf:Number($("conf").value)},[bitmap])}catch{if(current===worker)busy=false}}requestAnimationFrame(loop)}
$("conf").oninput=()=>{$("confValue").textContent=Math.round($("conf").value*100)+"%";needsFrame=true};
$("snap").onclick=()=>{const el=source==="camera"?video:image,w=el.videoWidth||el.naturalWidth,h=el.videoHeight||el.naturalHeight;if(!w||!h)return;const c=document.createElement("canvas");c.width=w;c.height=h;const g=c.getContext("2d");if(mirrored)g.setTransform(-1,0,0,1,w,0);g.drawImage(el,0,0);g.resetTransform();if(last)drawBoxes(g,last.boxes,{scale:w/last.width,width:w,x:0,y:0,font:Math.max(15,w/55)},mirrored);c.toBlob(blob=>{if(!blob)return;const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="yolo-"+Date.now()+".jpg";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)},"image/jpeg",.92)};
$("fullscreen").onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $("stage").requestFullscreen()}catch{showError(t("fullScreenError"))}};
new ResizeObserver(draw).observe($("stage"));addEventListener("pagehide",stop);language();loop();
