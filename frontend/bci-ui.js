/* NeuroVault BCI UI: acquisition (simulator | WebSocket backend), scope, scalp map, spectrum, decoders, face vision, NLP, fusion */
(()=>{const C=NVCore,g=id=>document.getElementById(id),FS=C.FS,NC=8,L=FS*5,NW=256;
let src='sim',ws=null,sim=C.makeSim((Date.now()&0xffff)+1),chains=C.CH.map(()=>C.makeChain(50)),disp=C.CH.map(()=>new Float32Array(L)),dp=0,tot=0,A=null,model=null,mi=0,miLab=null,blinks=0,rec=null,cal=null,faceExp='–',faceBs={},txt={s:0,t:0,w:''};
const blink=C.makeBlink(70),bq=[];
const push=raw=>{for(let c=0;c<NC;c++){disp[c][dp]=C.runChain(chains[c],raw[c])}dp=(dp+1)%L;tot++;if(rec&&rec.length<FS*900)rec.push([Date.now(),...raw])};
const win=c=>{const o=new Float32Array(NW);for(let i=0;i<NW;i++)o[i]=disp[c][(dp-NW+i+L*2)%L];return o};
/* ---- sources ---- */
g('bcSc').innerHTML=['neutral','relaxed','focused','eyes','left','right'].map(k=>`<button class="btn sb" data-s="${k}">${k==='eyes'?'eyes closed':k==='left'?'imagine L hand':k==='right'?'imagine R hand':k}</button>`).join('');
g('bcSc').onclick=e=>{const k=e.target.dataset.s;if(k&&src==='sim'&&!cal){sim.set(k);mark()}};const mark=()=>document.querySelectorAll('.sb').forEach(b=>b.classList.toggle('on',b.dataset.s===sim.state));mark();
g('bcSrc').onchange=()=>{src=g('bcSrc').value;if(src==='sim'&&ws){ws.close();ws=null}g('bcSt').textContent=src==='sim'?'Simulator running.':'Enter backend URL and press Connect.'};
g('bcConn').onclick=()=>{if(src!=='ws'){g('bcSt').textContent='Select the hardware source first.';return}try{ws&&ws.close();const wsUrl=g('bcWs').value.trim() || `${location.protocol==='https:'?'wss:':'ws:'}//${location.host}/ws`;
ws=new WebSocket(wsUrl);
 ws.onopen=()=>g('bcSt').textContent='Backend connected, streaming.';ws.onerror=()=>g('bcSt').textContent='Connection failed. Is the backend running? (see README)';ws.onclose=()=>{if(src==='ws')g('bcSt').textContent='Backend disconnected.'};
 ws.onmessage=m=>{const d=JSON.parse(m.data);if(!d.data)return;if(d.board)g('bcSt').textContent='Board: '+d.board+' · '+d.data.length+' ch';const n=d.data[0].length;for(let i=0;i<n;i++)push(C.CH.map((_,c)=>d.data[c]?d.data[c][i]:0))}}catch(e){g('bcSt').textContent='Bad URL'}};
/* ---- calibration (left vs right motor imagery) ---- */
g('bcCal').onclick=()=>startCal();
function startCal(){if(cal)return;cal={ph:0,t0:performance.now(),L:[],R:[]};}
function calTick(){if(!cal)return;const t=(performance.now()-cal.t0)/1000,seq=[['left','Imagine squeezing your LEFT hand',10],['right','Imagine squeezing your RIGHT hand',10]];
 if(cal.ph>=2)return;const[s,msg,d]=seq[cal.ph];if(src==='sim')sim.set(s);g('bcCue').textContent=`${msg}  (${Math.max(0,d-t).toFixed(0)} s)`;if(t>3&&A)(cal.ph?cal.R:cal.L).push(A.mi);
 if(t>d){cal.ph++;cal.t0=performance.now();if(cal.ph>=2){model=C.trainMI(cal.L,cal.R);g('bcCue').textContent=`Calibrated · class separability d′ = ${model.sep.toFixed(1)}${model.sep<1.5?' (weak: check electrode contact)':''}`;if(src==='sim')sim.set('neutral');mark();cal=null;setTimeout(()=>{if(!cal)g('bcCue').textContent=''},6000)}}}
g('bcRec').onclick=()=>{if(rec){g('bcRec').textContent='⏺ Record';g('bcSt').textContent=`Recorded ${rec.length} samples (${(rec.length/FS).toFixed(0)} s).`;}else{rec=[];g('bcRec').textContent='⏹ Stop'}};
g('bcCsv').onclick=()=>{if(!rec||!rec.length){g('bcSt').textContent='Press Record first.';return}const t='time_ms,'+C.CH.join(',')+'\n'+rec.map(r=>r.map((v,i)=>i?v.toFixed(3):v).join(',')).join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'text/csv'}));a.download='neurovault_eeg.csv';a.click()};
/* ---- drawing ---- */
const sc=g('bcScope'),sx=sc.getContext('2d');
function drawScope(){const W=sc.width,H=sc.height,rh=H/NC;sx.clearRect(0,0,W,H);sx.font='12px ui-monospace,monospace';const N=FS*4;
 for(let c=0;c<NC;c++){const y0=rh*(c+.5);sx.strokeStyle='#1d2f4d';sx.beginPath();sx.moveTo(40,y0);sx.lineTo(W,y0);sx.stroke();sx.fillStyle=q(c)==='good'?'#5dffb0':q(c)==='flat'?'#ff5d5d':'#ffb84d';sx.fillText(C.CH[c],4,y0+4);
  sx.strokeStyle='#3ee8ff';sx.beginPath();for(let i=0;i<N;i+=2){const v=disp[c][(dp-N+i+L*2)%L],x=40+(W-40)*i/N,y=y0-v*.22;i?sx.lineTo(x,y):sx.moveTo(x,y)}sx.stroke()}
 sx.fillStyle='#93a6c2';sx.fillText('4 s · ±100 µV/row',W-150,12)}
function q(c){let s=0,m=0;const n=FS;for(let i=0;i<n;i++)m+=disp[c][(dp-n+i+L*2)%L];m/=n;for(let i=0;i<n;i++)s+=(disp[c][(dp-n+i+L*2)%L]-m)**2;s=Math.sqrt(s/n);return tot<FS?'good':s<.5?'flat':s>120?'noisy':'good'}
const tp=g('bcTopo'),tx=tp.getContext('2d'),off=document.createElement('canvas');off.width=off.height=40;const ox=off.getContext('2d');
function cmap(t){t=Math.max(0,Math.min(1,t));const k=[[20,40,160],[40,200,230],[250,230,90],[240,100,20]],f=t*3,i=Math.min(2,f|0),u=f-i;return k[i].map((v,j)=>v+(k[i+1][j]-v)*u)}
function drawTopo(){if(!A)return;const b=g('bcBand').value,v=A.bp.map(o=>Math.log10(o[b]+1e-6)),mn=Math.min(...v),mx=Math.max(...v),im=ox.createImageData(40,40);
 for(let y=0;y<40;y++)for(let x=0;x<40;x++){const px=(x/39)*2-1,py=1-(y/39)*2,i=(y*40+x)*4;if(px*px+py*py>1){im.data[i+3]=0;continue}let a=0,w=0;for(let e=0;e<NC;e++){const d=(px-C.POS[e][0])**2+(py-C.POS[e][1])**2+.02,wt=1/(d*d);a+=wt*v[e];w+=wt}const[r,gg,bb]=cmap((a/w-mn)/(mx-mn+1e-9));im.data[i]=r;im.data[i+1]=gg;im.data[i+2]=bb;im.data[i+3]=255}
 ox.putImageData(im,0,0);const W=tp.width,R=W*.42,cx=W/2,cy=W/2+8;tx.clearRect(0,0,W,W);tx.imageSmoothingEnabled=true;tx.drawImage(off,cx-R,cy-R,2*R,2*R);tx.strokeStyle='#eaf2ff';tx.lineWidth=2;tx.beginPath();tx.arc(cx,cy,R,0,6.29);tx.moveTo(cx-14,cy-R+2);tx.lineTo(cx,cy-R-16);tx.lineTo(cx+14,cy-R+2);tx.stroke();tx.lineWidth=1;tx.font='11px ui-monospace,monospace';
 C.POS.forEach((p,e)=>{const x=cx+p[0]*R,y=cy-p[1]*R;tx.fillStyle='#000';tx.beginPath();tx.arc(x,y,4,0,6.29);tx.fill();tx.fillStyle='#fff';tx.fillText(C.CH[e],x+6,y+4)})}
const spc=g('bcSpec'),px=spc.getContext('2d');
function drawSpec(){const W=spc.width,H=spc.height;px.clearRect(0,0,W,H);const P=C.CH.map((_,c)=>C.psd(win(c))),df=P[0].df,n=Math.floor(45/df),a=[];let mx=0;for(let i=1;i<=n;i++){let s=0;for(const p of P)s+=p.psd[i];a.push(s/NC);mx=Math.max(mx,s/NC)}
 const cols={delta:'#4466ff33',theta:'#44ccff33',alpha:'#44ff9933',beta:'#ffcc4433',gamma:'#ff664433'};for(const k in C.BANDS){px.fillStyle=cols[k];const[l,h]=C.BANDS[k];px.fillRect(l/45*W,0,(h-l)/45*W,H);px.fillStyle='#93a6c2';px.font='10px monospace';px.fillText(k,l/45*W+2,10)}
 px.strokeStyle='#3ee8ff';px.beginPath();a.forEach((v,i)=>{const x=(i+1)*df/45*W,y=H-4-Math.log10(1+v*10)/Math.log10(1+mx*10)*(H-24);i?px.lineTo(x,y):px.moveTo(x,y)});px.stroke()}
/* ---- analysis loop (4 Hz) ---- */
setInterval(()=>{if(tot<NW)return;A=C.analyse(C.CH.map((_,c)=>win(c)));const st=C.mentalState(A);const bk=blink(C.CH.map((_,c)=>win(c)),performance.now());if(bk)blinks++;mi=A.mi;const d=model?C.decodeMI(model,mi):null;miLab=d;if(window.SignalSound){SignalSound.update(A.rel,{blink:bk});if(d&&d.label!=='uncertain'&&d.label!==(window._lastMI||'')){SignalSound.event('mi',d.label)}window._lastMI=d?d.label:''}
 g('bcOut').innerHTML=`state &nbsp;<b>${st}</b><br>engagement β/(α+θ) &nbsp;${A.eng.toFixed(2)}<br>blinks &nbsp;${blinks} (${(blinks/(tot/FS/60||1)).toFixed(0)}/min)<br>motor imagery &nbsp;${d?`<b>${d.label}</b> (P(L)=${d.p.toFixed(2)})`:'not calibrated'}<br>ln μ(C3/C4) &nbsp;${mi.toFixed(2)}`;
 g('bcBars').innerHTML=Object.keys(C.BANDS).map(k=>`<div class="br"><span>${k}</span><div class="bar"><i style="width:${(A.rel[k]*100).toFixed(0)}%"></i></div><span>${(A.rel[k]*100).toFixed(0)}%</span></div>`).join('');
 g('bcQ').innerHTML='<span class="st">contact:</span>'+C.CH.map((n,c)=>{const z=q(c);return`<span class="st" style="color:${z==='good'?'#5dffb0':z==='flat'?'#ff5d5d':'#ffb84d'}">● ${n}</span>`}).join('');drawSpec();drawTopo();fuse()},250);
g('bcBand').onchange=drawTopo;
let last=performance.now(),acc=0;(function frame(t){const dt=Math.min(.2,(t-last)/1000);last=t;if(src==='sim'){acc+=dt*FS;const n=acc|0;acc-=n;for(let i=0;i<n;i++)push(sim.next())}calTick();drawScope();requestAnimationFrame(frame)})(last);
/* ---- face vision: MediaPipe FaceLandmarker blendshapes → expression ---- */
let lm=null,vid=g('fVid'),ov=g('fOv'),ox2=ov.getContext('2d'),fRun=false;
function expr(b){const m=(...k)=>k.reduce((s,x)=>s+(b[x]||0),0)/k.length,smile=m('mouthSmileLeft','mouthSmileRight'),frown=m('mouthFrownLeft','mouthFrownRight'),brow=m('browDownLeft','browDownRight'),up=b.browInnerUp||0,jaw=b.jawOpen||0,wide=m('eyeWideLeft','eyeWideRight');
 if(smile>.4)return['Happy',smile];if(jaw>.3&&wide>.25)return['Surprised',(jaw+wide)/2];if(brow>.45)return['Angry / intense',brow];if(frown>.25||(up>.4&&frown>.1))return['Sad / worried',Math.max(frown,up)];return['Neutral',.5]}
g('fBtn').onclick=async()=>{if(fRun)return;g('fOut').textContent='Loading vision model…';try{const st=await navigator.mediaDevices.getUserMedia({video:{width:480,height:360,facingMode:'user'}});vid.srcObject=st;await vid.play();
 const M=await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs'),fs=await M.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm');
 lm=await M.FaceLandmarker.createFromOptions(fs,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'},runningMode:'VIDEO',outputFaceBlendshapes:true,numFaces:1});fRun=true;g('fBtn').textContent='Face analysis running';let lt=0;
 (function lp(){if(!fRun)return;if(vid.currentTime!==lt){lt=vid.currentTime;const r=lm.detectForVideo(vid,performance.now());ox2.clearRect(0,0,480,360);if(r.faceLandmarks&&r.faceLandmarks[0]){ox2.fillStyle='#3ee8ff';for(const p of r.faceLandmarks[0])ox2.fillRect(p.x*480,p.y*360,1.5,1.5);
  const b={};r.faceBlendshapes[0].categories.forEach(c=>b[c.categoryName]=c.score);faceBs=b;const[e,s]=expr(b);faceExp=e;g('fOut').textContent=`Expression: ${e} (${(s*100).toFixed(0)}%) · smile ${(b.mouthSmileLeft*100|0)}% · brow-down ${(b.browDownLeft*100|0)}% · jaw ${(b.jawOpen*100|0)}%`}else{faceExp='no face';g('fOut').textContent='No face detected.'}}requestAnimationFrame(lp)})()}catch(e){g('fOut').textContent='Camera/model unavailable: '+e.message+' (needs HTTPS or localhost + internet for model download)'}};
/* ---- NLP: sentiment (lexicon + negation + intensifiers) and intent routing ---- */
const POSW={great:2,good:1.5,happy:2,calm:1.5,relaxed:1.5,love:2,excited:2,awesome:2,fine:.8,better:1,focused:1,energetic:1.5,confident:1.5,nice:1.2},NEGW={bad:-1.5,sad:-2,tired:-1.2,angry:-2,stressed:-2,anxious:-2,worried:-1.5,terrible:-2.5,awful:-2.5,sick:-1.5,pain:-1.5,hate:-2,bored:-1,confused:-1,frustrated:-2,headache:-1.5,exhausted:-2},INT={very:1.5,really:1.4,so:1.3,extremely:1.8,bit:.6,slightly:.5,little:.6},NOT=new Set(['not','no','never',"don't","isn't","can't","won't",'dont','cant']);
function nlp(t){const w=t.toLowerCase().replace(/[^a-z' ]/g,' ').split(/\s+/).filter(Boolean);let s=0,n=0,hits=[];w.forEach((x,i)=>{const v=POSW[x]??NEGW[x];if(v==null)return;let m=1;const p=w[i-1],pp=w[i-2];if(INT[p])m=INT[p];else if(INT[pp]&&NOT.has(pp)===false)m=INT[pp];if(NOT.has(p)||NOT.has(pp))m*=-.8;s+=v*m;n++;hits.push(x)});return{score:n?Math.max(-1,Math.min(1,s/(2*Math.sqrt(n)))):0,hits}}
function intent(t){const l=t.toLowerCase();if(/calibrat/.test(l))return'cal';let m=l.match(/(?:simulate|set|imagine|switch to)\s+(relaxed|focused|neutral|eyes closed|left|right)/);if(m)return'sim:'+m[1];if(/(export|save|download).*(data|csv|eeg)/.test(l))return'csv';if(/(how|what).*(feel|focus|state|mind|relax|attention|mood|brain)/.test(l)||/\bhow am i\b/.test(l))return'state';if(/\bblink/.test(l))return'blink';if(/\bhelp\b|what can you do/.test(l))return'help';return'chat'}
function say2(t){g('nlOut').textContent=t;try{if(typeof say==='function')say(t)}catch(e){}}
function handle(t){if(!t.trim())return;const k=intent(t),s=nlp(t);if(s.hits.length)txt={s:s.score,t:Date.now(),w:s.hits.join(', ')};let r;
 if(k==='cal'){startCal();r='Starting calibration. Follow the on-screen cue: imagine squeezing each hand for ten seconds.'}
 else if(k.startsWith('sim:')){const m={'eyes closed':'eyes'}[k.slice(4)]||k.slice(4);if(src==='sim'){sim.set(m);mark();r='Simulator set to '+m+'.'}else r='Simulator controls apply only to the simulator source.'}
 else if(k==='csv'){g('bcCsv').click();r='Exporting the recording.'}else if(k==='blink')r=`${blinks} blinks detected so far.`;
 else if(k==='state'){const f=fuse(true);r=`EEG: ${f.eeg}. Face: ${faceExp}. Affect estimate: ${f.label}.`}
 else if(k==='help')r='Try: calibrate · simulate focused · how focused am I · export csv, or just tell me how you feel.';
 else r=s.hits.length?`Sentiment ${s.score>0?'positive':s.score<0?'negative':'neutral'} (${s.score.toFixed(2)}) from: ${s.hits.join(', ')}.`:'I did not detect an emotional cue or command. Say help for options.';
 g('nlOut').textContent=`intent: ${k} · sentiment: ${s.score.toFixed(2)}\n`+r;try{typeof say==='function'&&say(r)}catch(e){}}
g('nlGo').onclick=()=>{handle(g('nlIn').value);g('nlIn').value=''};g('nlIn').onkeydown=e=>{if(e.key==='Enter')g('nlGo').click()};
g('nlMic').onclick=()=>{const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){g('nlOut').textContent='Speech recognition unsupported in this browser.';return}const r=new SR;r.lang='en-IN';r.onresult=e=>{const t=e.results[0][0].transcript;g('nlIn').value=t;handle(t)};r.onerror=e=>g('nlOut').textContent='Mic error: '+e.error;r.start();g('nlOut').textContent='Listening…'};
/* ---- fusion: valence from face+text, arousal from EEG engagement ---- */
function fuse(ret){const eeg=A?C.mentalState(A):'no data',fv=faceBs.mouthSmileLeft!==undefined?Math.max(-1,Math.min(1,((faceBs.mouthSmileLeft+faceBs.mouthSmileRight)/2)*2.2-((faceBs.mouthFrownLeft+faceBs.mouthFrownRight)/2)*2.5-((faceBs.browDownLeft+faceBs.browDownRight)/2)*1.2)):null,tv=Date.now()-txt.t<45000?txt.s:null;
 const parts=[[fv,.5],[tv,.5]].filter(p=>p[0]!=null),val=parts.length?parts.reduce((a,p)=>a+p[0]*p[1],0)/parts.reduce((a,p)=>a+p[1],0):0,aro=A?Math.min(1,A.eng/1.5):0,conf=(parts.length+(A?1:0))/3;
 const label=!parts.length?(A?(aro>.6?'Engaged (valence unknown)':aro<.15?'Calm / low arousal':'Neutral'):'–'):val>.15?(aro>.4?'Positive & engaged':'Calm & content'):val<-.15?(aro>.4?'Stressed / frustrated':'Low mood / tired'):'Neutral';
 const o={eeg,label,val,aro,conf};if(ret)return o;g('fuOut').innerHTML=`EEG state &nbsp;${eeg}<br>Face &nbsp;${faceExp}${fv!=null?` (valence ${fv.toFixed(2)})`:''}<br>Text &nbsp;${tv!=null?tv.toFixed(2)+' ['+txt.w+']':'–'}<br>→ <b>${label}</b> · evidence ${(conf*100).toFixed(0)}%`}
window.NV_BCI={sim,push,get model(){return model}};})();
