/* NeuroVault BCI core: filters, FFT, band power, state + motor-imagery decoding, physiological EEG simulator.
   Pure functions (no DOM) so it runs in browser and Node (tests/core.test.js). Units: microvolts. */
(function(root){
const FS=250,CH=['Fp1','Fp2','C3','C4','P3','P4','O1','O2'];
const BANDS={delta:[1,4],theta:[4,8],alpha:[8,12],beta:[13,30],gamma:[30,45]};
const POS=[[-.3,.85],[.3,.85],[-.55,0],[.55,0],[-.45,-.5],[.45,-.5],[-.25,-.85],[.25,-.85]]; // 10-20 scalp x,y (nose up)
function biquad(type,f0,Q,fs){fs=fs||FS;const w=2*Math.PI*f0/fs,c=Math.cos(w),s=Math.sin(w)/(2*Q);let b0,b1,b2;
 if(type==='lp'){b0=(1-c)/2;b1=1-c;b2=b0}else if(type==='hp'){b0=(1+c)/2;b1=-(1+c);b2=b0}else{b0=1;b1=-2*c;b2=1}
 const a0=1+s;return{b0:b0/a0,b1:b1/a0,b2:b2/a0,a1:-2*c/a0,a2:(1-s)/a0,x1:0,x2:0,y1:0,y2:0}}
function step(k,x){const y=k.b0*x+k.b1*k.x1+k.b2*k.x2-k.a1*k.y1-k.a2*k.y2;k.x2=k.x1;k.x1=x;k.y2=k.y1;k.y1=y;return y}
/* per-channel chain: 1 Hz high-pass, mains notch (50/60), 45 Hz low-pass */
function makeChain(mains){return[biquad('hp',1,.707),biquad('notch',mains||50,30),biquad('lp',45,.707)]}
const runChain=(ch,x)=>{for(const k of ch)x=step(k,x);return x};
function fft(re,im){const n=re.length;for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]]}}
 for(let len=2;len<=n;len<<=1){const a=-2*Math.PI/len,wr=Math.cos(a),wi=Math.sin(a);for(let i=0;i<n;i+=len){let cr=1,ci=0;for(let j=0;j<len/2;j++){const u=i+j,v=u+len/2,tr=re[v]*cr-im[v]*ci,ti=re[v]*ci+im[v]*cr;re[v]=re[u]-tr;im[v]=im[u]-ti;re[u]+=tr;im[u]+=ti;const t=cr*wr-ci*wi;ci=cr*wi+ci*wr;cr=t}}}}
/* single-window Hann PSD (uV^2/Hz) */
function psd(x,fs){fs=fs||FS;const n=x.length,re=new Float64Array(n),im=new Float64Array(n);let m=0;for(const v of x)m+=v;m/=n;let wp=0;
 for(let i=0;i<n;i++){const w=.5-.5*Math.cos(2*Math.PI*i/(n-1));re[i]=(x[i]-m)*w;wp+=w*w}
 fft(re,im);const p=new Float64Array(n/2);for(let i=0;i<n/2;i++)p[i]=2*(re[i]*re[i]+im[i]*im[i])/(fs*wp);return{psd:p,df:fs/n}}
function bandPower(P,lo,hi){let s=0;for(let i=Math.ceil(lo/P.df);i<=Math.floor(hi/P.df)&&i<P.psd.length;i++)s+=P.psd[i]*P.df;return s}
const avg=a=>a.reduce((s,v)=>s+v,0)/Math.max(1,a.length),variance=(a,m)=>a.reduce((s,v)=>s+(v-m)**2,0)/Math.max(1,a.length);
/* windows[ch] = 256 filtered samples */
function analyse(windows){const bp=windows.map(w=>{const P=psd(w),o={};for(const k in BANDS)o[k]=bandPower(P,...BANDS[k]);o.mu=bandPower(P,8,12);return o});
 const mean=(idx,k)=>avg(idx.map(i=>bp[i][k])),all=[0,1,2,3,4,5,6,7],occ=[4,5,6,7];
 let tot=0;const m={};for(const k in BANDS){m[k]=mean(all,k);tot+=m[k]}const rel={};for(const k in BANDS)rel[k]=m[k]/tot;
 const eng=m.beta/(mean(occ,'alpha')+m.theta+1e-9);            // engagement index  beta/(alpha+theta)
 const mi=Math.log(bp[2].mu+1e-9)-Math.log(bp[3].mu+1e-9);      // ln mu(C3) - ln mu(C4)
 return{bp,eng,mi,rel,mean:m}}
function mentalState(a){if(a.rel.alpha>.5&&a.eng<.15)return'Relaxed / eyes closed';if(a.eng>1)return'Focused / engaged';if(a.eng<.15)return'Relaxed';return'Neutral'}
/* motor-imagery decoder: 1-D LDA on ln(mu C3 / mu C4), trained from calibration trials */
function trainMI(fL,fR){const mL=avg(fL),mR=avg(fR),sd=Math.sqrt((variance(fL,mL)+variance(fR,mR))/2)+1e-6;return{th:(mL+mR)/2,sign:mL>mR?1:-1,sd,sep:Math.abs(mL-mR)/sd}}
function decodeMI(mod,f){if(!mod)return null;const z=mod.sign*(f-mod.th)/(mod.sd*1.5),p=1/(1+Math.exp(-z));return{p,label:p>.65?'LEFT hand':p<.35?'RIGHT hand':'uncertain'}}
function makeBlink(thr){let last=-1e9;return(win,tMs)=>{let pk=0;for(const c of[0,1]){const w=win[c];for(let i=w.length-50;i<w.length;i++)pk=Math.max(pk,Math.abs(w[i]))}
 if(pk>(thr||70)&&tMs-last>400){last=tMs;return true}return false}}
/* physiological EEG simulator: coloured 1/f background + alpha/mu/beta/theta rhythms + blinks + EMG + mains hum */
const STATES={neutral:{a:9,b:5,t:4,mu:[8,8]},relaxed:{a:14,b:3,t:4,mu:[9,9]},focused:{a:5,b:9,t:3,mu:[7,7]},eyes:{a:28,b:3,t:4,mu:[10,10]},left:{a:8,b:5,t:4,mu:[10,2.5]},right:{a:8,b:5,t:4,mu:[2.5,10]}};
function makeSim(seed){let s=seed||1;const rn=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296},g=()=>Math.sqrt(-2*Math.log(rn()+1e-12))*Math.cos(2*Math.PI*rn());
 const cur={a:9,b:5,t:4,mu:[8,8]};let target='neutral',t=0,nextBlink=2,blinkT=-1,emg=0;const lp=CH.map(()=>[0,0,0]),ph=CH.map(()=>[0,1,2,3].map(()=>rn()*6.28)),wA=[.2,.2,.35,.35,.8,.8,1,1];
 return{set(n){target=n},get state(){return target},
  next(){const T=STATES[target],r=.006;cur.a+=(T.a-cur.a)*r;cur.b+=(T.b-cur.b)*r;cur.t+=(T.t-cur.t)*r;cur.mu[0]+=(T.mu[0]-cur.mu[0])*r;cur.mu[1]+=(T.mu[1]-cur.mu[1])*r;
   t+=1/FS;if(t>nextBlink){blinkT=t;nextBlink=t+2.5+rn()*4}if(rn()<.0004)emg=.35;emg*=.995;const bl=blinkT>0?Math.exp(-((t-blinkT-.1)**2)/(2*.04**2)):0,w=2*Math.PI*t;
   return CH.map((_,c)=>{const q=lp[c];q[0]=.99*q[0]+g()*1.2;q[1]=.9*q[1]+g()*.9;q[2]=.5*q[2]+g()*.6;let v=q[0]*.25+q[1]*.5+q[2]*.6+g()*.8;const p=ph[c];
    const ampA=c===2?cur.mu[0]:c===3?cur.mu[1]:cur.a*wA[c];
    v+=ampA*Math.sin(w*10+p[0])+cur.b*.7*Math.sin(w*21+p[1])+cur.b*.5*Math.sin(w*17+p[3])+cur.t*Math.sin(w*6+p[2]);
    if(c<2)v+=bl*(110+10*c);v+=emg*g()*(c<2?12:4)+1.5*Math.sin(w*50)+10*Math.sin(w*.15+c);return v})}}}
const api={FS,CH,BANDS,POS,STATES,biquad,makeChain,runChain,fft,psd,bandPower,analyse,mentalState,trainMI,decodeMI,makeBlink,makeSim,avg};
if(typeof module!=='undefined')module.exports=api;else root.NVCore=api})(typeof window!=='undefined'?window:globalThis);
