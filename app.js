const toast = document.getElementById('toast');
let toastTimer;
function notify(message){toast.textContent=message;toast.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('show'),2600)}
document.getElementById('walletBtn').addEventListener('click',()=>notify('Wallet integration is not configured yet.'));
document.getElementById('submitOrder').addEventListener('click',()=>notify('Connect a supported wallet to continue. This demo does not submit trades.'));
document.querySelectorAll('.side-toggle button').forEach(button=>button.addEventListener('click',()=>{
  document.querySelectorAll('.side-toggle button').forEach(item=>item.classList.remove('active'));
  button.classList.add('active');
  document.getElementById('submitOrder').firstChild.textContent=button.dataset.side==='long'?'Connect wallet to go long ':'Connect wallet to go short ';
}));
const leverage=document.getElementById('leverage');
leverage.addEventListener('input',()=>document.getElementById('levValue').textContent=leverage.value+'×');
document.querySelectorAll('.quick-sizes button').forEach(button=>button.addEventListener('click',()=>{
  document.getElementById('sizeInput').value=button.dataset.size;
}));
document.querySelectorAll('.tabs button').forEach(button=>button.addEventListener('click',()=>{
  document.querySelectorAll('.tabs button').forEach(item=>item.classList.remove('selected'));
  button.classList.add('selected');
  notify('Chart interval set to '+button.textContent+'. Connect a market data feed for live candles.');
}));