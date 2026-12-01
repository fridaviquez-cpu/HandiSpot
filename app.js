/* HandiSpot | Project creator: Frida Viquez */
/* HandiSpot prototype • Copyright (c) 2026. DEMO DATA ONLY.
   A real pilot needs an authoritative spot inventory, calibrated sensors, permissions, and a secure backend. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const origin = {lat:41.881832, lng:-87.62782};
  const STORAGE_WATCH = 'handispot-watch-v1';
  const STORAGE_SAVED = 'handispot-saved-v1';
  const STATUS = {
    available:{label:'Open',color:'green',text:'Sample location marked available'},
    occupied:{label:'Occupied',color:'red',text:'Sample location marked occupied'},
    unknown:{label:'Unknown',color:'yellow',text:'Not enough sensor information'}
  };
  function getStored(key){try{const value=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(value)?value.filter(v=>typeof v==='string'):[]}catch{return []}}
  function saveStored(key, values){try{localStorage.setItem(key,JSON.stringify([...values]))}catch{}}
  const state = {
    spots:[],original:[],selected:null,filterAvailable:false,filterVan:false,filterCurb:false,
    search:'',view:'explore',sortClosest:true,user:null,map:null,markers:new Map(),userMarker:null,
    saved:new Set(getStored(STORAGE_SAVED)),watching:new Set(getStored(STORAGE_WATCH)),server:false,demoMode:true,
    simulation:new Map(),notifyPermission:false
  };
  function esc(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
  function statusOf(spot){return STATUS[spot.status]||STATUS.unknown}
  function haversine(a,b){const R=3958.76, rad=Math.PI/180,dLat=(b.lat-a.lat)*rad,dLng=(b.lng-a.lng)*rad;
    const z=Math.sin(dLat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dLng/2)**2;return 2*R*Math.asin(Math.min(1,Math.sqrt(z)))}
  function distanceLabel(spot){const d=haversine(state.user||origin,spot);return `${d.toFixed(d<1?1:1)} mi ${state.user?'away':'from Loop'}`}
  function filtered(){return state.spots.filter(s=>{
    if(state.view==='saved'&&!state.saved.has(s.id))return false;
    if(state.filterAvailable&&s.status!=='available')return false;
    if(state.filterVan&&!s.vanAccessible)return false;
    if(state.filterCurb&&!s.curbCut)return false;
    if(state.search&&!`${s.name} ${s.address} ${s.distanceHint} ${s.id}`.toLowerCase().includes(state.search.toLowerCase()))return false;
    return true;
  }).sort((a,b)=>state.sortClosest?haversine(state.user||origin,a)-haversine(state.user||origin,b):a.name.localeCompare(b.name))}
  let toastTimer;
  function toast(message){const e=$('toast');e.textContent=message;e.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>e.classList.remove('show'),3600)}
  async function initialize(){
    try{
      const resp=await fetch('./api/spots',{cache:'no-store'});
      if(!resp.ok)throw Error('No API');
      const data=await resp.json();if(!Array.isArray(data.spots))throw Error('Invalid API response');
      state.spots=data.spots;state.original=JSON.parse(JSON.stringify(data.spots));state.server=true;
      state.demoMode=data.mode==='demo';$('connectionText').textContent=data.mode==='pilot'?'Sensor pilot connected':'Demo server connected';
    }catch{
      try{if(Array.isArray(window.HANDISPOT_DEMO_SPOTS)){state.original=window.HANDISPOT_DEMO_SPOTS;}
        else{const resp=await fetch('./data/spots.json');if(!resp.ok)throw Error('no fixture');state.original=await resp.json();}
        state.spots=JSON.parse(JSON.stringify(state.original));
      }catch{state.spots=[];state.original=[];toast('Open this app through a local web server. See README.md.');}
      $('connectionText').textContent='Interactive demo · local mode';
    }
    state.selected=null;
    bindActions();initMap();refresh();if(state.server)listenForUpdates();
    if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
  }
  function listenForUpdates(){
    try{const es=new EventSource('./api/events');
      es.addEventListener('spots',async()=>{
        try{const r=await fetch('./api/spots',{cache:'no-store'});if(!r.ok)return;
          const data=await r.json();if(!Array.isArray(data.spots))return;
          applyNewSpots(data.spots);
        }catch{toast('Sensor feed lost. Showing last known status.');}
      });
      es.onerror=()=>{$('connectionText').textContent='Reconnecting to sensor feed…';if(!state.demoMode){state.spots=state.spots.map(s=>({...s,status:'unknown'}));refresh()}};
      es.onopen=async()=>{$('connectionText').textContent=state.demoMode?'Demo server connected':'Sensor pilot connected';try{const r=await fetch('./api/spots',{cache:'no-store'});if(r.ok){const d=await r.json();if(Array.isArray(d.spots))applyNewSpots(d.spots)}}catch{}};
    }catch{}
  }
  function applyNewSpots(next){
    const old=new Map(state.spots.map(s=>[s.id,s.status]));state.spots=next;
    for(const s of next){if(state.watching.has(s.id)&&s.status==='available'&&old.get(s.id)!=='available')announceAvailable(s)}
    refresh();
  }
  function announceAvailable(s){toast(`${s.name}: marked available ${s.source==='sensor'?'by sensor':'in demo'}!`);
    if(typeof Notification!=='undefined'&&Notification.permission==='granted')try{new Notification('HandiSpot spot alert',{body:`${s.name} is marked available. Verify signage before parking.`,icon:'./icons/icon-192.png'})}catch{};
  }
  function showDialog(id){const d=$(id);if(d&&!d.open)d.showModal()}
  function closeDialog(id){const d=$(id);if(d?.open)d.close()}
  function bindActions(){
    $('learnButton').addEventListener('click',()=>showDialog('infoDialog'));
    $('sensorLabButton')?.addEventListener('click',()=>openLab());
    $('mobileLab').addEventListener('click',()=>openLab());
    $('notificationButton').addEventListener('click',()=>{updateAlertsDialog();showDialog('alertsDialog')});
    document.querySelectorAll('[data-close]').forEach(el=>el.addEventListener('click',()=>closeDialog(el.dataset.close)));
    document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d)d.close()}));
    document.querySelectorAll('[data-view]').forEach(el=>el.addEventListener('click',()=>setView(el.dataset.view)));
    $('searchInput').addEventListener('input',e=>{state.search=e.target.value.trim();refresh()});
    $('searchInput').addEventListener('keydown',e=>{if(e.key==='Escape'){e.target.value='';state.search='';refresh()}});
    document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('searchInput').focus()}});
    $('filterAvailable').addEventListener('click',()=>toggleFilter('filterAvailable','filterAvailable'));
    $('filterVan').addEventListener('click',()=>toggleFilter('filterVan','filterVan'));
    $('filterCurb').addEventListener('click',()=>toggleFilter('filterCurb','filterCurb'));
    $('clearFilters').addEventListener('click',()=>{state.filterAvailable=false;state.filterVan=false;state.filterCurb=false;state.search='';$('searchInput').value='';refresh()});
    $('sortButton').addEventListener('click',()=>{state.sortClosest=!state.sortClosest;$('sortLabel').textContent=state.sortClosest?'Nearest':'Name';refresh()});
    $('locateButton').addEventListener('click',locate);
    $('labSpot').addEventListener('change',syncLabCheckboxes);
    $('magCheck').addEventListener('change',renderLabResult);
    $('radarCheck').addEventListener('change',renderLabResult);
    $('applyLab').addEventListener('click',applyLab);
    $('resetLab').addEventListener('click',resetLab);
    $('enableNotifications').addEventListener('click',async()=>{
      if(!('Notification' in window)){toast('Browser notifications are unavailable here. Alerts still show while the app is open.');return}
      let result;try{result=await Notification.requestPermission()}catch{toast('Notifications unavailable on this device.');return}
      toast(result==='granted'?'Notifications enabled while HandiSpot is open.':'Notifications were not enabled.');
    });
  }
  function setView(view){state.view=view;document.querySelectorAll('[data-view]').forEach(el=>el.classList.toggle('is-active',el.dataset.view===view));
    $('resultEyebrow').textContent=view==='saved'?'YOUR FAVORITES':'STREET PARKING';
    if(view==='saved')state.filterAvailable=false;
    refresh();if(view==='insights'){if(!state.selected&&filtered().length)selectSpot(filtered()[0].id,false);const detail=$('detailContent').querySelector('details:last-of-type');if(detail){detail.open=true;detail.scrollIntoView({behavior:'smooth',block:'nearest'})}};
    if(view==='saved')$('results').scrollIntoView({behavior:'smooth',block:'nearest'});
  }
  function toggleFilter(field,id){state[field]=!state[field];refresh()}
  function refresh(){
    for(const [key,id] of [['filterAvailable','filterAvailable'],['filterVan','filterVan'],['filterCurb','filterCurb']]){
      $(id).classList.toggle('active',!!state[key]);$(id).setAttribute('aria-pressed',String(!!state[key]));
    }
    const spots=filtered();$('resultCount').textContent=spots.length;
    $('availableMetric').textContent=state.spots.filter(s=>s.status==='available').length;
    $('resultNote').textContent=state.view==='saved'?'Saved locations on this device':state.user?'Sample curb locations · distance from you':'Sample curb locations · distance from downtown Chicago';
    $('watchBadge').hidden=state.watching.size===0;
    if(state.selected&&!spots.some(s=>s.id===state.selected))state.selected=null;
    renderList(spots);renderDetail();refreshMapMarkers();
  }
  function renderList(spots){const el=$('spotList');
    if(!spots.length){el.innerHTML=`<div class="empty">${state.view==='saved'?'No saved spots yet. Tap the heart on a spot to save it.':'No spots match those filters. Try “Clear filters”.'}</div>`;return}
    el.innerHTML=spots.map(s=>{const st=statusOf(s);return `<button type="button" class="spot-card ${state.selected===s.id?'selected':''}" data-spot="${esc(s.id)}" aria-label="Select ${esc(s.name)}, ${st.label}" aria-pressed="${state.selected===s.id}"><span class="spot-icon ${esc(s.status)}">P</span><span class="spot-main"><span class="spot-name">${esc(s.name)}</span><span class="spot-address">${esc(s.address)}</span><span class="spot-meta"><span class="status-label ${esc(s.status)}">● ${st.label}</span><span class="spot-distance">${distanceLabel(s)}</span></span></span><span class="spot-chevron">›</span></button>`}).join('');
    el.querySelectorAll('[data-spot]').forEach(btn=>btn.addEventListener('click',()=>selectSpot(btn.dataset.spot,true)));
  }
  function selectSpot(id,fly){if(!state.spots.some(s=>s.id===id))return;state.selected=id;refresh();const s=state.spots.find(x=>x.id===id);
    if(fly&&state.map&&s){state.map.flyTo([s.lat,s.lng],Math.max(14,state.map.getZoom()),{duration:.6})}
    if(window.innerWidth<=720&&fly)document.querySelector('.detail-panel').scrollIntoView({behavior:'smooth',block:'start'});
  }
  function feature(label,yes,ico){return `<div class="feature-card ${yes?'':'no'}"><span class="feature-icon">${ico}</span><strong>${esc(label)}</strong><small>${yes?'Listed in sample':'Not confirmed in sample'}</small></div>`}
  function insightHtml(s){const vals=[50,66,78,73,61,44,58,69,76,53,40,34];const offset=s.id.charCodeAt(s.id.length-1)%4;
    return `<section class="detail-section"><div class="section-head"><h3>Predictive insights</h3><span class="about-badge">DEMO MODEL</span></div><div class="insights-card"><div style="display:flex;justify-content:space-between;gap:8px"><strong style="font-size:11px">Illustrative daily demand</strong><span class="subtext">Higher bar = busier</span></div><div class="bar-chart" role="img" aria-label="Illustrative hourly occupancy chart, not actual data">${vals.map((v,i)=>`<div class="bar-col"><div class="bar-fill" style="height:${Math.max(12,Math.min(95,v+((i+offset)%3-1)*10))}%"></div></div>`).join('')}</div><div class="chart-labels"><span>8 AM</span><span>12 PM</span><span>4 PM</span><span>8 PM</span></div></div><div class="forecast-tiles"><div class="forecast-tile"><strong>Morning</strong><span>Sample trend only</span></div><div class="forecast-tile"><strong>Evening</strong><span>Sample trend only</span></div></div><p class="insights-description">A real prediction needs months of historical sensor records, weather/events and validation. No live forecast is available yet.</p></section>`}
  function renderDetail(){const target=$('detailContent');const s=state.spots.find(x=>x.id===state.selected);
    document.querySelector('.detail-panel').hidden=!s; if(!s){target.innerHTML='<div class="detail-top"><h2>Select a parking location</h2><p class="intro">Pick a sample spot on the map.</p></div>';return}
    const st=statusOf(s),saved=state.saved.has(s.id),watched=state.watching.has(s.id);
    const sensorStatus=s.source==='sensor'?'Sensor report':'Sample sensor reading';
    const mag=s.magnetometerDetected,rad=s.radarDetected;
    const confirmed=s.source==='sensor'&&s.status!=='unknown';
    target.innerHTML=`<section class="detail-top"><div class="panel-eyebrow"><button type="button" class="close-button" id="closeDetail" aria-label="Close parking details">×</button><span class="eyebrow">${s.source==='sensor'?'SENSOR PILOT · UNVALIDATED':'PUBLIC STREET PARKING · SAMPLE'}</span><button class="favorite-button ${saved?'active':''}" id="favoriteButton" aria-label="${saved?'Remove saved spot':'Save spot'}" aria-pressed="${saved}">${saved?'♥':'♡'}</button></div><h2>${esc(s.name)}</h2><p class="detail-address"><span aria-hidden="true">⌖</span>${esc(s.address)}</p><div class="detail-status ${esc(s.status)}"><span class="status-dot ${st.color}"></span><div><strong>${st.label} ${s.source==='sensor'?'· sensor report':'· demo status'}</strong><small>${confirmed?'Ground sensors agree; accuracy not field-validated':s.source==='sensor'?'Sensor status is uncertain or stale':'Simulated occupancy · fees and signage unverified'}</small></div></div></section>
    <section class="detail-section"><div class="section-head"><h3>Accessibility features</h3><span class="subtext">Unverified sample</span></div><div class="features">${feature('Van access',s.vanAccessible,'♿')}${feature('Curb access',s.curbCut,'↗')}${feature('Level access',s.levelAccess,'▤')}${feature('GPS waypoint',true,'⌖')}</div><p class="microcopy">Sample features are illustrative. Confirm signage, aisles and access on site.</p></section>
    <section class="detail-section"><div class="section-head"><h3>Ready to go?</h3><span class="subtext">${distanceLabel(s)}</span></div><div class="action-stack"><a class="primary-button full" href="${directionsUrl(s)}" target="_blank" rel="noopener noreferrer" id="directionsLink">↗ &nbsp; Get driving directions</a><div class="action-grid"><button type="button" class="secondary-button" id="watchButton">${watched?'✓ Watching':'♧ Watch spot'}</button><button type="button" class="secondary-button" id="shareButton">↗ Share</button></div></div><p class="microcopy">Sample waypoint only. Check posted restrictions and meter rules.</p></section>
    <details class="detail-section"><summary>Sensor verification</summary><div class="section-head"><h3>Sensor verification</h3><span class="subtext">${sensorStatus}</span></div><div class="sensor-rows"><div class="sensor-row"><span>◉ Magnetometer</span><strong class="${mag===true?'sensor-yes':mag===false?'sensor-no':'sensor-unknown'}">${mag===true?'DETECTED':mag===false?'CLEAR':'NOT CONNECTED'}</strong></div><div class="sensor-row"><span>◉ Radar presence</span><strong class="${rad===true?'sensor-yes':rad===false?'sensor-no':'sensor-unknown'}">${rad===true?'DETECTED':rad===false?'CLEAR':'NOT CONNECTED'}</strong></div><div class="sensor-row"><span>▣ Edge camera</span><strong class="sensor-unknown">NOT CONNECTED</strong></div><div class="sensor-row"><span>▣ Device</span><strong>${esc(s.deviceId||'DEMO')}</strong></div></div><p class="insights-description">Dual verification: two occupied readings = occupied; two clear readings = available; conflicting readings = unknown.</p></details>
    <details class="detail-section"><summary>Predictive insights (demo)</summary>${insightHtml(s)}</details><div class="detail-footer">HandiSpot prototype by Frida Viquez.<br />Built to make accessible travel easier for families.</div>`;
    $('closeDetail').addEventListener('click',()=>{state.selected=null;refresh()});
    $('favoriteButton').addEventListener('click',()=>{saved?state.saved.delete(s.id):state.saved.add(s.id);saveStored(STORAGE_SAVED,state.saved);toast(saved?'Removed from saved spots':'Saved to this device');refresh()});
    $('watchButton').addEventListener('click',()=>{watched?state.watching.delete(s.id):state.watching.add(s.id);saveStored(STORAGE_WATCH,state.watching);toast(watched?'Spot alerts removed':'Watching for a status change while this app is open');refresh()});
    $('shareButton').addEventListener('click',async()=>{const url=directionsUrl(s);if(navigator.share){try{await navigator.share({title:`HandiSpot: ${s.name}`,text:'Prototype sample location (not verified parking)',url})}catch{}}else if(navigator.clipboard&&window.isSecureContext){try{await navigator.clipboard.writeText(url);toast('Sample location link copied')}catch{toast('Could not copy link; use directions to share.')}}else{toast('Use the directions button to share this location')}});
  }
  function directionsUrl(s){const dest=encodeURIComponent(`${s.lat},${s.lng}`);return `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving`}
  function initMap(){if(typeof window.L==='undefined'){$('fallbackMap').hidden=false;$('map').style.display='none';return}
    const map=L.map('map',{zoomControl:false,scrollWheelZoom:true}).setView([41.8825,-87.6315],13);state.map=map;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap contributors',maxZoom:19}).addTo(map);
    L.control.zoom({position:'bottomright'}).addTo(map);
    setTimeout(()=>map.invalidateSize(),100);
  }
  function pinHtml(s){return `<div class="parking-pin ${esc(s.status)} ${s.id===state.selected?'highlight':''}"><span class="pin-head">P</span></div>`}
  function refreshMapMarkers(){if(!state.map)return;const visible=filtered(),ids=new Set(visible.map(s=>s.id));
    for(const [id,marker] of state.markers){if(!ids.has(id)){marker.remove();state.markers.delete(id)}}
    for(const s of visible){let marker=state.markers.get(s.id);
      const icon=L.divIcon({className:'',html:pinHtml(s),iconSize:[36,43],iconAnchor:[17,41]});
      if(marker){marker.setIcon(icon);marker.setLatLng([s.lat,s.lng])}
      else{marker=L.marker([s.lat,s.lng],{icon,title:`${s.name}: ${statusOf(s).label}`,alt:`${s.name}: ${statusOf(s).label}`}).addTo(state.map);marker.on('click',()=>selectSpot(s.id,false));state.markers.set(s.id,marker)}
    }
  }
  function locate(){if(!('geolocation' in navigator)){toast('Location isn’t supported in this browser. Showing Chicago.');return}
    toast('Requesting your location. You can choose Allow or Deny.');
    navigator.geolocation.getCurrentPosition(position=>{
      state.user={lat:position.coords.latitude,lng:position.coords.longitude};
      if(state.map){if(state.userMarker)state.userMarker.remove();
        state.userMarker=L.marker([state.user.lat,state.user.lng],{icon:L.divIcon({className:'',html:'<div class="user-location"></div>',iconSize:[20,20],iconAnchor:[10,10]})}).addTo(state.map).bindTooltip('Your location');
        state.map.flyTo([state.user.lat,state.user.lng],14)}
      toast('Location enabled. List sorted by your position.');refresh();
    },()=>toast('Could not get your location. You can still explore Chicago.'),{enableHighAccuracy:false,timeout:12000,maximumAge:120000});
  }
  function openLab(){const select=$('labSpot');select.innerHTML=state.spots.map(s=>`<option value="${esc(s.id)}">${esc(s.id)} · ${esc(s.name)}</option>`).join('');select.value=state.selected||state.spots[0]?.id;syncLabCheckboxes();showDialog('sensorDialog')}
  function syncLabCheckboxes(){const spot=state.spots.find(s=>s.id===$('labSpot').value);$('magCheck').checked=spot?.magnetometerDetected??spot?.status==='occupied';$('radarCheck').checked=spot?.radarDetected??spot?.status==='occupied';renderLabResult()}
  function sampleSensorStatus(){const a=$('magCheck').checked,b=$('radarCheck').checked;return a===b?(a?'occupied':'available'):'unknown'}
  function renderLabResult(){const status=sampleSensorStatus();const st=STATUS[status];$('labResult').innerHTML=`<span class="status-dot ${st.color}"></span><div><strong>${st.label}</strong><small>${status==='unknown'?'Signals conflict; the safe result is unknown':status==='available'?'Both sensors report a clear space':'Both sensors detect a vehicle'}</small></div>`}
  async function applyLab(){const id=$('labSpot').value,mag=$('magCheck').checked,rad=$('radarCheck').checked;
    if(state.server&&state.demoMode){try{const resp=await fetch('./api/demo/simulate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({spotId:id,magnetometerDetected:mag,radarDetected:rad})});if(!resp.ok)throw Error('Demo API rejected update');
        const data=await resp.json();applyNewSpots(data.spots);toast('Demo sensor update shared with open app sessions.');
      }catch{toast('Server update failed. Updating only this browser.');localUpdate(id,mag,rad)}}
    else if(state.server&&!state.demoMode){toast('Sensor lab is disabled in pilot mode. Use an authenticated hardware feed.');return}
    else{localUpdate(id,mag,rad);toast('Demo status updated in this browser.')}
    state.selected=id;refresh();closeDialog('sensorDialog');
  }
  function localUpdate(id,mag,rad){const s=state.spots.find(x=>x.id===id);if(!s)return;const old=s.status;s.status=mag===rad?(mag?'occupied':'available'):'unknown';s.magnetometerDetected=mag;s.radarDetected=rad;s.source='demo';if(state.watching.has(id)&&s.status==='available'&&old!=='available')announceAvailable(s)}
  async function resetLab(){if(state.server&&state.demoMode){try{const resp=await fetch('./api/demo/reset',{method:'POST'});if(!resp.ok)throw Error();const d=await resp.json();state.spots=d.spots}catch{toast('Could not reset demo server');return}}
    else if(state.server){toast('Reset is disabled in pilot mode.');return}
    else{state.spots=JSON.parse(JSON.stringify(state.original))}
    refresh();syncLabCheckboxes();toast('All demo locations reset to their original sample states.')
  }
  function updateAlertsDialog(){$('watchDescription').textContent=state.watching.size?`Watching ${state.watching.size} sample spot${state.watching.size>1?'s':''}. You'll get a notification if a watched spot becomes available while this app is open.`:'No watched spots yet. Open any parking location and tap “Watch spot”.'}
  initialize();
})();
