// Panther live public-market frontend. No wallet or order execution is connected.
const toast = document.getElementById('toast');
let toastTimer;
function notify(message){toast.textContent=message;toast.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('show'),2800)}
document.getElementById('walletBtn').addEventListener('click',()=>notify('Wallet integration is not configured yet.'));
document.getElementById('submitOrder').addEventListener('click',()=>notify('This is a market-data demo. No trades can be submitted.'));
document.querySelectorAll('.side-toggle button').forEach(button=>button.addEventListener('click',()=>{
  document.querySelectorAll('.side-toggle button').forEach(item=>item.classList.remove('active'));
  button.classList.add('active');
  document.getElementById('submitOrder').firstChild.textContent=button.dataset.side==='long'?'Preview long · demo ':'Preview short · demo ';
  updateOrderEstimate();
}));
const leverage=document.getElementById('leverage');
leverage.addEventListener('input',()=>{
  document.getElementById('levValue').textContent=leverage.value+'×';
  updateOrderEstimate();
});
const sizeInput=document.getElementById('sizeInput');
sizeInput.addEventListener('input',updateOrderEstimate);
document.querySelectorAll('.quick-sizes button').forEach(button=>button.addEventListener('click',()=>{
  sizeInput.value=button.dataset.size;
  updateOrderEstimate();
}));
function updateOrderEstimate(){
  const notional=Number(sizeInput.value), lev=Number(leverage.value)||1;
  const side=document.querySelector('.side-toggle button.active')?.dataset.side||'long';
  const valid=Number.isFinite(notional)&&notional>0&&lastPrice>0;
  $('requiredMargin').textContent=valid?price(notional/lev):'—';
  $('estimatedFee').textContent=valid?price(notional*0.0005):'—';
  if(valid){
    // Educational approximation only; actual liquidation depends on venue rules and account margin.
    const maintenance=0.005;
    const liq=side==='long'
      ? lastPrice*Math.max(0,1-(1/lev)+maintenance)
      : lastPrice*(1+(1/lev)-maintenance);
    $('liquidationPrice').textContent=price(liq);
  }else $('liquidationPrice').textContent='—';
}

const API='https://data-api.binance.vision/api/v3';
const WS='wss://data-stream.binance.vision:443/stream?streams=';
const intervals=['1m','5m','15m','1h','4h','1d'];
let symbol='BTCUSDT', interval='15m', candles=[], socket=null, reconnectTimer=null, lastPrice=null, dayStats={};
const $=id=>document.getElementById(id);
const number=(v,d=2)=>Number(v).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const price=(v)=>{v=Number(v);return '$'+v.toLocaleString('en-US',{minimumFractionDigits:v<1?4:2,maximumFractionDigits:v<1?6:2})};
const base=()=>symbol.replace('USDT','');
function setFeed(text,ok=false){$('feedStatus').textContent=text;$('feedStatus').classList.toggle('connected',ok)}
function setPrice(value){lastPrice=Number(value);$('currentPrice').textContent=price(lastPrice);$('orderPrice').textContent=price(lastPrice);updateOrderEstimate()}
function update24h(t){
  dayStats=t;
  const change=Number(t.priceChangePercent||0), el=$('priceChange');
  el.textContent=(change>=0?'+':'')+number(change,2)+'% · 24H';
  el.className=change>=0?'up':'down';
  const vol=Number(t.quoteVolume||0);
  $('dayVolume').textContent=vol>=1e9?'$'+number(vol/1e9,2)+'B':vol>=1e6?'$'+number(vol/1e6,2)+'M':'$'+number(vol,0);
}
function updateTicker(t){
  const node=document.querySelector('[data-ticker="'+t.symbol+'"]');
  if(!node)return;
  node.querySelector('b').textContent=price(t.lastPrice);
  const change=Number(t.priceChangePercent||0), badge=node.querySelector('small');
  badge.textContent=(change>=0?'+':'')+number(change,2)+'%';
  badge.className=change>=0?'up':'down';
}
function updateCandle(k){
  const candle={time:k.t,open:+k.o,high:+k.h,low:+k.l,close:+k.c,volume:+k.v};
  const idx=candles.findIndex(c=>c.time===candle.time);
  if(idx>=0)candles[idx]=candle;else candles.push(candle);
  if(candles.length>180)candles=candles.slice(-180);
  setPrice(candle.close);renderChart();updateCandleStats(candle);
}
function updateCandleStats(c){
  $('candleOpen').textContent=number(c.open,2);
  $('candleHigh').textContent=number(c.high,2);
  $('candleLow').textContent=number(c.low,2);
}
function renderChart(){
  const canvas=$('priceChart'),wrap=canvas.parentElement,rect=wrap.getBoundingClientRect();
  if(!rect.width||!rect.height)return;
  const dpr=Math.min(window.devicePixelRatio||1,2),w=rect.width,h=rect.height-24;
  canvas.width=Math.floor(w*dpr);canvas.height=Math.floor(h*dpr);canvas.style.width=w+'px';canvas.style.height=h+'px';
  const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);
  if(!candles.length)return;
  const left=5,right=65,top=12,bottom=12,plotW=w-left-right,plotH=h-top-bottom;
  const visible=candles.slice(-90), lows=visible.map(c=>c.low), highs=visible.map(c=>c.high);
  let min=Math.min(...lows),max=Math.max(...highs),pad=(max-min)*.12||Math.abs(max)*.002;
  min-=pad;max+=pad;
  const y=v=>top+(max-v)/(max-min)*plotH;
  ctx.font='10px "DM Mono", monospace';ctx.textAlign='right';ctx.textBaseline='middle';
  for(let i=0;i<5;i++){const val=max-(max-min)*i/4,yy=top+plotH*i/4;ctx.strokeStyle='#263027';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(w-right+5,yy);ctx.stroke();ctx.fillStyle='#7c887c';ctx.fillText(val.toLocaleString('en-US',{maximumFractionDigits:2}),w-5,yy);}
  const step=plotW/visible.length,cw=Math.max(2,Math.min(9,step*.62));
  visible.forEach((c,i)=>{
    const x=left+i*step+step/2,up=c.close>=c.open,col=up?'#b8f36b':'#ef7777';
    ctx.strokeStyle=col;ctx.fillStyle=col;ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(x,y(c.high));ctx.lineTo(x,y(c.low));ctx.stroke();
    const bodyTop=Math.min(y(c.open),y(c.close)),bodyH=Math.max(1,Math.abs(y(c.open)-y(c.close)));
    ctx.fillRect(x-cw/2,bodyTop,cw,bodyH);
  });
  const last=visible[visible.length-1],py=y(last.close);
  ctx.setLineDash([4,4]);ctx.strokeStyle='#b8f36b88';ctx.beginPath();ctx.moveTo(left,py);ctx.lineTo(w-right+3,py);ctx.stroke();ctx.setLineDash([]);
  ctx.fillStyle='#b8f36b';ctx.fillRect(w-right+5,py-9,60,18);ctx.fillStyle='#11170d';ctx.textAlign='center';ctx.fillText(number(last.close,last.close<1?5:2),w-right+35,py);
  const first=visible[0].time,lastTime=visible[visible.length-1].time;
  $('chartTimes').innerHTML=[0,.25,.5,.75,1].map(p=>{const d=new Date(first+(lastTime-first)*p);return '<span>'+d.toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit',hour12:false})+'</span>'}).join('');
  $('chartLoading').hidden=true;
}
async function loadCandles(){
  $('chartLoading').hidden=false;$('chartLoading').textContent='Loading '+base()+' candles…';
  try{
    const response=await fetch(API+'/klines?symbol='+symbol+'&interval='+interval+'&limit=150');
    if(!response.ok)throw new Error('Market data HTTP '+response.status);
    const rows=await response.json();
    candles=rows.map(r=>({time:r[0],open:+r[1],high:+r[2],low:+r[3],close:+r[4],volume:+r[5]}));
    const last=candles[candles.length-1];if(last){setPrice(last.close);updateCandleStats(last);}
    renderChart();$('chartLoading').hidden=true;$('chartStatus').textContent='Candlesticks · Binance public data';
  }catch(error){$('chartLoading').hidden=false;$('chartLoading').textContent='Unable to load candles. Check connection or try again.';$('chartStatus').textContent='Feed unavailable';setFeed('OFFLINE');}
}
async function loadTicker(){
  try{
    const symbols=['BTCUSDT','ETHUSDT','SOLUSDT','BNBUSDT'];
    const results=await Promise.all(symbols.map(s=>fetch(API+'/ticker/24hr?symbol='+s).then(r=>{if(!r.ok)throw Error('ticker');return r.json()})));
    results.forEach(t=>{updateTicker(t);if(t.symbol===symbol){update24h(t);setPrice(t.lastPrice)}});
  }catch(e){/* websocket ticker may still populate the strip */}
}
function connectStreams(){
  clearTimeout(reconnectTimer);if(socket){socket.onclose=null;socket.close();}
  const streams=[symbol.toLowerCase()+'@kline_'+interval,...['btcusdt','ethusdt','solusdt','bnbusdt'].map(s=>s+'@ticker')];
  socket=new WebSocket(WS+streams.join('/'));
  socket.onopen=()=>setFeed('LIVE',true);
  socket.onmessage=event=>{
    try{const msg=JSON.parse(event.data),d=msg.data;if(!d)return;
      if(d.e==='kline'&&d.s===symbol)updateCandle(d.k);
      else if(d.e==='24hrTicker'){updateTicker(d);if(d.s===symbol)update24h(d);}
    }catch(e){/* ignore malformed market messages */}
  };
  socket.onerror=()=>setFeed('RECONNECTING');
  socket.onclose=()=>{setFeed('RECONNECTING');reconnectTimer=setTimeout(connectStreams,3000)};
}
async function selectMarket(next){
  symbol=next;const b=base();
  $('pairTitle').innerHTML=b+' <span class="muted">/ USDT</span>';
  $('orderMarketLabel').textContent=b+'/USDT · DEMO';
  document.title='Panther — '+b+'/USDT Demo';
  $('chartLoading').hidden=false;
  if(socket){socket.onclose=null;socket.close();socket=null;}
  candles=[];await Promise.all([loadCandles(),loadTicker()]);connectStreams();
}
document.querySelectorAll('.tabs button[data-interval]').forEach(button=>button.addEventListener('click',()=>{
  interval=button.dataset.interval;
  document.querySelectorAll('.tabs button').forEach(item=>item.classList.toggle('selected',item===button));
  selectMarket(symbol);
}));
$('pairSelect').addEventListener('change',e=>selectMarket(e.target.value));
window.addEventListener('resize',renderChart);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&(!socket||socket.readyState>1))connectStreams()});
loadCandles();loadTicker();connectStreams();
