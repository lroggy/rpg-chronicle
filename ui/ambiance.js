const el=id=>document.getElementById(id);
function youtubeVideoId(value){
  const url=new URL(value);
  if(url.protocol!=='https:'||url.port||url.username||url.password)throw Error('Utilise une URL YouTube en HTTPS.');
  const path=url.pathname.split('/').filter(Boolean);
  let id;
  if(url.hostname==='youtu.be'&&path.length===1)id=path[0];
  if(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com'].includes(url.hostname)){
    if(url.pathname==='/watch')id=url.searchParams.get('v');
    else if(path.length===2&&['shorts','live','embed'].includes(path[0]))id=path[1];
  }
  if(!id||!/^[-_a-zA-Z0-9]{11}$/.test(id))throw Error('Cette URL ne désigne pas une vidéo YouTube.');
  return id;
}
el('videoForm').onsubmit=event=>{
  event.preventDefault();
  el('videoError').textContent='';
  try{
    const id=youtubeVideoId(el('videoUrl').value.trim());
    const player=el('player');
    player.src='https://www.youtube.com/embed/'+id+'?autoplay=1';
    player.hidden=false;
    el('openYouTube').href='https://www.youtube.com/watch?v='+id;
    el('openYouTube').hidden=el('stopVideo').hidden=false;
  }catch(error){el('videoError').textContent=error.message}
};
el('stopVideo').onclick=()=>{
  const player=el('player');
  player.removeAttribute('src');
  player.hidden=el('openYouTube').hidden=el('stopVideo').hidden=true;
};
async function api(route,method='GET'){
  const response=await fetch(route,{method});
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'Connexion YouTube indisponible.');
  return result;
}
async function accountStatus(){
  try{
    const {configured,account}=await api('/youtube/account');
    el('accountStatus').textContent=account?'Compte autorisé'+(account.channel?' · '+account.channel:''):
      configured?'Aucun compte autorisé.':'Client OAuth à configurer pour autoriser un compte.';
    el('connect').hidden=!configured||!!account;
    el('disconnect').hidden=!account;
  }catch(error){el('accountStatus').textContent='';el('accountError').textContent=error.message}
}
el('connect').onclick=async()=>{
  el('connect').disabled=true;
  try{location.assign((await api('/youtube/authorize','POST')).url)}
  catch(error){el('accountError').textContent=error.message;el('connect').disabled=false}
};
el('disconnect').onclick=async()=>{
  el('accountError').textContent='';
  try{await api('/youtube/disconnect','POST');await accountStatus()}
  catch(error){el('accountError').textContent=error.message}
};
const feedback=new URLSearchParams(location.search).get('youtube');
const messages={expired:'La demande d’autorisation a expiré. Réessaie.',cancelled:'Connexion Google annulée.',
  failed:'La connexion YouTube a échoué. Vérifie le client OAuth et l’activation de YouTube Data API.'};
if(feedback){
  el('accountError').textContent=Object.hasOwn(messages,feedback)?messages[feedback]:'';
  el('youtubeAccount').open=true;
  history.replaceState(null,'','/#ambiance');
}
void accountStatus();

el('openAmbianceDesktop').onclick = async () => {
  el('openAmbianceDesktop').disabled = true;
  try {
    await api('/ambiance/open-desktop', 'POST');
    el('ambianceDesktopFeedback').textContent = 'Ouverture du navigateur d’ambiance…';
  } catch (error) { el('ambianceDesktopFeedback').textContent = error.message; }
  finally { el('openAmbianceDesktop').disabled = false; }
};
