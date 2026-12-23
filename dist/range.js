const canvas = document.querySelector('#range'), ctx = canvas.getContext('2d');
const ui = { club:document.querySelector('#club'), aim:document.querySelector('#aim'), aimValue:document.querySelector('#aimValue'), success:document.querySelector('#success'), carry:document.querySelector('#carry'), phase:document.querySelector('#phase'), message:document.querySelector('#message'), analysis:document.querySelector('#analysis'), place:document.querySelector('#placeBall'), swing:document.querySelector('#swing'), reset:document.querySelector('#reset') };
// BALL と打ち出し線は固定。長いクラブほど、アバターの立ち位置をボールから遠ざける。
const clubs = { driver:{ label:'Driver', carry:205, launch:13, stanceX:-15 }, iron7:{ label:'7 Iron', carry:135, launch:27, stanceX:-2 }, pw:{ label:'PW', carry:88, launch:43, stanceX:2 } };
let ballReady = false, holdStart = null, swing = null, pose = 0, flight = null, spacePressPhase = null, last = performance.now();
function resize() { const r=canvas.getBoundingClientRect(), d=Math.min(2,devicePixelRatio||1); const w=Math.round(r.width*d),h=Math.round(r.height*d); if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;} }
function projection(x,y,z=0){ const w=canvas.width,h=canvas.height, depth=Math.max(0,Math.min(1,y/245)); const groundY=h*(.84-.39*depth); return { x:w*.5+x*w/180, y:groundY-z*h*.54/65 }; }
function setup(){ const club=clubs[ui.club.value]; return { stance:projection(club.stanceX,2), ball:projection(0,2), target:projection(0,245) }; }
function line(a,b,color,width=2){ ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke(); }
function surface(a,b,color,width){ctx.save();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.restore();}
function text(value,x,y,color,size=14,align='center'){ctx.fillStyle=color;ctx.font=`800 ${size}px system-ui`;ctx.textAlign=align;ctx.fillText(value,x,y);}
function drawAvatar(){
  // 横（やや後方）から見た右利きのアドレス。足はボールの左、クラブは右下の球へ向かう。
  // 1〜4 は体の後ろへのテイクバック、6 がボール位置、7〜9 はフォロー。
  // 手元は常に体の近くに残し、固定長のシャフトの先端だけが大きな円弧を描く。
  // 手元の x はアドレス（-36）よりボール側、すなわち画面右へは出さない。
  // 体の右でテイクバックし、インパクトを挟んで体の左へフォローする対称的な円弧。
  // Point 7 からは手元も左上へ運び、シャフトが胴体を横切らずに抜ける。
  // 点線（BALL から打ち出し方向）より右へ出ない低いテイクバック。
  // Point 2 は地面近くを左へ、Point 3 から離陸し、以降もヘッドは点線の左側に収める。
  // Point 3 は余裕のある標準トップ。Point 4 はそこから少しだけ深く入る最大パワー用。
  // Point 7〜9 は手元を胸から頭の横まで運ぶ、高いフォローとフルフィニッシュ。
  // Point 6 以降は、まずヘッドを飛球線方向（右上）へ投げ出す。
  // そのまま上空を通ってプレイヤーの左肩へ向かう弧を描く。
  // Point 7 以降も手元・上半身・クラブを同じ回転方向で運び、途中では止めない。
  const w=canvas.width,h=canvas.height,handFrames=[[-64,-96],[-71,-100],[-98,-154],[-110,-172],[-79,-121],[-64,-96],[-88,-154],[-120,-205],[-146,-242]],shaftOffsets=[0,.32,3,3.35,1.2,0,-.9,-1.9,-2.7];
  const low=Math.max(0,Math.min(8,Math.floor(pose))),high=Math.min(8,low+1),mix=pose-low,interpolate=(axis)=>handFrames[low][axis]+(handFrames[high][axis]-handFrames[low][axis])*mix;
  const {stance,ball}=setup();
  // 手描きの基準姿勢：膝を曲げ、腰・肩・頭がボール側（右）へ前傾する。
  const hip={x:stance.x-145,y:stance.y-130},shoulder={x:stance.x-92,y:stance.y-222},neck={x:stance.x-70,y:stance.y-253},head={x:stance.x-51,y:stance.y-279};
  // 手元は肩の真下を基準に、わずかにボール側へ置く。クラブはここから BALL へ伸びる。
  const grip={x:stance.x+interpolate(0),y:stance.y+interpolate(1)},addressGrip={x:stance.x+handFrames[0][0],y:stance.y+handFrames[0][1]};
  const shaftVector={x:ball.x-addressGrip.x,y:ball.y-5-addressGrip.y},shaftLength=Math.hypot(shaftVector.x,shaftVector.y),addressAngle=Math.atan2(shaftVector.y,shaftVector.x);
  const swingAngle=addressAngle+shaftOffsets[low]+(shaftOffsets[high]-shaftOffsets[low])*mix;
  const currentAngle=swingAngle;
  const club={x:grip.x+Math.cos(currentAngle)*shaftLength,y:grip.y+Math.sin(currentAngle)*shaftLength};
  // 後方カメラでは、トップだけ腹側が開く。インパクト後のフォローは背中側へ戻る。
  const backswingTurn=pose<=3?pose/3:pose<=5?(5-pose)/2:0,followTurn=pose>5?Math.min(1,(pose-5)/3):0;
  const turn=Math.max(backswingTurn,followTurn),frontFacing=backswingTurn,shoulderSpan=16+24*turn;
  const farShoulder={x:shoulder.x-shoulderSpan,y:shoulder.y+8*turn},nearShoulder={x:shoulder.x+shoulderSpan,y:shoulder.y-3*turn};
  const farHip={x:hip.x-11,y:hip.y+2},nearHip={x:hip.x+11,y:hip.y-2},followBackView=pose>5.12;
  // 腰は後ろに残し、膝だけをボール側へ出す。横から見て「逆く」になるアドレス。
  const legKnee={x:hip.x+31,y:stance.y-67},foot={x:stance.x-132,y:stance.y};
  const nearElbow={x:(nearShoulder.x+grip.x)*.5,y:(nearShoulder.y+grip.y)*.5+16},farElbow={x:(farShoulder.x+grip.x)*.5,y:(farShoulder.y+grip.y)*.5+13};
  ctx.save();ctx.strokeStyle='#d8f8cf';ctx.lineWidth=Math.max(2,w/580);
  // 背面は青緑＋背骨、腹側は暖色＋胸骨の V 字で識別できるようにする。
  // フィニッシュでは腕・手元・クラブの根元は背中の向こう側にある。
  // 腕を消すのではなく先に描き、背中で隠れる部分だけを覆う。
  // そのため、肩や肘の輪郭から出た部分は背面側の腕として見える。
  if(followBackView){
    surface(farShoulder,farElbow,'#a8755d',14);surface(farElbow,{x:grip.x-5,y:grip.y+4},'#a8755d',12);
    surface(nearShoulder,nearElbow,'#b88263',13);surface(nearElbow,grip,'#b88263',11);
    line(farShoulder,farElbow,'#9ee0d4',1.5);line(farElbow,{x:grip.x-5,y:grip.y+4},'#9ee0d4',1.5);
    line(nearShoulder,nearElbow,'#a9e8dc',1.5);line(nearElbow,grip,'#a9e8dc',1.5);
    line(grip,club,'#d1ad4f',3);ctx.fillStyle='#8dad68';ctx.beginPath();ctx.arc(grip.x,grip.y,4,0,Math.PI*2);ctx.fill();
  }
  ctx.fillStyle=frontFacing>.08?'#d9995f':'#287f78';ctx.beginPath();ctx.moveTo(farShoulder.x,farShoulder.y);ctx.lineTo(nearShoulder.x,nearShoulder.y);ctx.lineTo(nearHip.x,nearHip.y);ctx.lineTo(farHip.x,farHip.y);ctx.closePath();ctx.fill();
  // 人物の面。後方視点では脚と腕が重なり、体が開く時だけ奥側の腕が現れる。
  surface(hip,legKnee,'#365057',24);surface(legKnee,foot,'#293e49',19);surface({x:foot.x-9,y:foot.y},{x:foot.x+14,y:foot.y},'#e4eee2',11);
  if(!followBackView){surface(nearShoulder,nearElbow,'#e5b184',15);surface(nearElbow,grip,'#e5b184',13);}
  if(!followBackView&&turn>.06){ctx.save();ctx.globalAlpha=turn;surface(farShoulder,farElbow,'#bd835f',14);surface(farElbow,{x:grip.x-5,y:grip.y+4},'#bd835f',12);ctx.restore();}
  ctx.fillStyle='#e5b184';ctx.beginPath();ctx.arc(head.x,head.y,16,0,Math.PI*2);ctx.fill();
  line(farShoulder,nearShoulder,'#d8f8cf');line(farShoulder,farHip,'#d8f8cf');line(nearShoulder,nearHip,'#d8f8cf');line(farHip,nearHip,'#d8f8cf');
  const torsoTop={x:(farShoulder.x+nearShoulder.x)/2,y:(farShoulder.y+nearShoulder.y)/2},torsoBottom={x:(farHip.x+nearHip.x)/2,y:(farHip.y+nearHip.y)/2};
  if(frontFacing>.08){line(torsoTop,torsoBottom,'#ffd48a',2);line(torsoTop,{x:torsoBottom.x-9,y:torsoBottom.y-18},'#ffd48a',1.5);line(torsoTop,{x:torsoBottom.x+9,y:torsoBottom.y-18},'#ffd48a',1.5);text('腹側',torsoTop.x,torsoTop.y-13,'#ffe0a1',Math.max(9,w/135));}
  else {ctx.save();ctx.setLineDash([3,4]);line(torsoTop,torsoBottom,'#79e1d5',2);ctx.restore();text('背面',torsoTop.x,torsoTop.y-13,'#9eece1',Math.max(9,w/135));}
  line(neck,nearShoulder,'#d8f8cf');ctx.setLineDash([7,5]);ctx.beginPath();ctx.arc(head.x,head.y,16,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
  // 正対へ回るほど、キャップのつばを横顔用の右向きから短くする。
  ctx.fillStyle='#b9ed7f';ctx.beginPath();ctx.moveTo(head.x+5,head.y-15);ctx.lineTo(head.x+30*(1-turn)+9*turn,head.y-11);ctx.lineTo(head.x+10,head.y-25);ctx.closePath();ctx.fill();
  // 下半身は回転させず、後方からは両脚が重なった一本の姿勢に見せる。
  line(hip,legKnee,'#d8f8cf');line(legKnee,foot,'#d8f8cf');line({x:foot.x-12,y:foot.y},{x:foot.x+15,y:foot.y},'#d8f8cf',3);
  // アドレスは腕を一本だけ描く。テイクバックで胸が開くにつれ、奥の腕を少しずつ見せる。
  if(!followBackView){
    line(nearShoulder,nearElbow,'#edffd7');line(nearElbow,grip,'#edffd7');
    if(turn>.06){ctx.save();ctx.globalAlpha=turn;line(farShoulder,farElbow,'#d8f8cf');line(farElbow,{x:grip.x-5,y:grip.y+4},'#d8f8cf');ctx.restore();}
    line(grip,club,'#f3cc58',3);ctx.fillStyle='#b9ed7f';ctx.beginPath();ctx.arc(grip.x,grip.y,4,0,Math.PI*2);ctx.fill();
  }
  // Point 1 のクラブ先端と同じ位置。未セット時も姿勢確認用のゴースト球を見せる。
  if(!ballReady){ctx.setLineDash([3,3]);ctx.strokeStyle='#f8ffe2bb';ctx.lineWidth=2;ctx.beginPath();ctx.arc(ball.x,ball.y-5,Math.max(4,w/180),0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);text('BALL',ball.x+12,ball.y-12,'#efffd0',Math.max(9,w/130),'left');}
  text(`SIDE / REAR-SIDE VIEW · RIGHT-HANDED · POINT ${Math.min(9,Math.floor(pose)+1)}`,stance.x,stance.y+30,'#d8f8cf',Math.max(10,w/105));ctx.restore();
}
function drawRange(){ resize(); const w=canvas.width,h=canvas.height; const sky=ctx.createLinearGradient(0,0,0,h);sky.addColorStop(0,'#4d9bad');sky.addColorStop(.52,'#b8e0d0');sky.addColorStop(.53,'#438f4e');sky.addColorStop(1,'#174f32');ctx.fillStyle=sky;ctx.fillRect(0,0,w,h); const horizon=h*.45; for(let y=0;y<9;y++){const d=y/8,yy=horizon+(h-horizon)*d;ctx.fillStyle=y%2?'#438f4e':'#4d9f50';ctx.fillRect(0,yy,w,(h-horizon)/8+1);} for(let lane=-3;lane<=3;lane++){const a=projection(lane*18,0),b=projection(lane*34,245);line(a,b,'#d7ffc344',1);} [50,100,150,200,250].forEach(yd=>{const p=projection(0,yd*.9144);ctx.strokeStyle='#eaffc488';ctx.setLineDash([5,7]);ctx.beginPath();ctx.moveTo(0,p.y);ctx.lineTo(w,p.y);ctx.stroke();ctx.setLineDash([]);text(`${yd} yd`,w-12,p.y-4,'#eaffd6',Math.max(10,w/105),'right');ctx.fillStyle='#f4cf67';ctx.beginPath();ctx.ellipse(p.x,p.y,Math.max(8,w/120),Math.max(3,w/300),0,0,Math.PI*2);ctx.fill();}); for(let i=0;i<18;i++){const x=i/(17)*w, y=horizon+Math.sin(i*7)*8;ctx.fillStyle='#184f32';ctx.beginPath();ctx.arc(x,y,18+(i%3)*8,Math.PI,0);ctx.fill();} const {ball,target}=setup();ctx.save();ctx.strokeStyle='#f5ffe0aa';ctx.lineWidth=2;ctx.setLineDash([8,8]);ctx.beginPath();ctx.moveTo(ball.x,ball.y);ctx.lineTo(target.x,target.y);ctx.stroke();ctx.setLineDash([]);text('打ち出し方向',target.x+8,target.y+18,'#efffd0',Math.max(10,w/110),'left');ctx.restore(); drawAvatar();if(ballReady){ctx.fillStyle='#fff';ctx.strokeStyle='#173427';ctx.lineWidth=2;ctx.beginPath();ctx.arc(ball.x,ball.y-5,Math.max(4,w/180),0,Math.PI*2);ctx.fill();ctx.stroke();} if(flight){const p=projection(flight.x,flight.y,Math.max(0,flight.z));ctx.fillStyle='#fffce0';ctx.shadowColor='#fff7b0';ctx.shadowBlur=14;ctx.beginPath();ctx.arc(p.x,p.y,Math.max(4,w/170),0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;flight.trail.slice(-28).forEach((q,i)=>{const t=projection(q.x,q.y,Math.max(0,q.z));ctx.fillStyle=`rgba(255,248,186,${i/34})`;ctx.fillRect(t.x-1,t.y-1,2,2);});} }
function setMessage(phase,message,analysis){ui.phase.textContent=phase;ui.message.textContent=message;if(analysis)ui.analysis.textContent=analysis;}
function startSwing(){if(holdStart!==null||swing||flight)return;holdStart=performance.now();setMessage('Point 1→4・テイクバック','Space を押している長さでトップの深さを選びます。Point 3 は安定、Point 4 は最大パワーですが再現性が下がります。');}
function releaseSwing(){if(holdStart===null)return;const held=performance.now()-holdStart;holdStart=null;const started=performance.now(),peak=Math.max(.8,Math.min(3,held/260));swing={phase:'downswing',started,peak,impactAt:started+760,hit:false,followStarted:null};setMessage('Point 5・切り返し','クラブが BALL に戻る Point 6 を狙って、もう一度 Space を一回だけ押してください。早過ぎても遅過ぎても成功度が下がります。');}
function attemptImpact(){if(!swing||swing.phase!=='downswing'||swing.hit)return;const error=Math.abs(performance.now()-swing.impactAt),timing=Math.max(8,100-error*.32),power=55+swing.peak/3*45,stability=swing.peak<=2.25?100:(100-(swing.peak-2.25)*48);const score=Math.round(Math.max(5,Math.min(100,(timing*.55+power*.25+stability*.2))));swing.hit=true;ui.success.textContent=`${score} / 100`;if(ballReady)launchBall(score,swing.peak);else setMessage('素振り（ボール未設置）',`成功度 ${score} でしたが、ボールが置かれていないため飛びません。左下の「ボールを置く」を押してから、もう一度スイングしてください。`,`点線の BALL は姿勢確認用です。白く塗りつぶされた球が実際に打てるボールです。`);}
function launchBall(score,peak){const club=clubs[ui.club.value],aim=Number(ui.aim.value)*Math.PI/180,carry=club.carry*(.48+score*.0052)*(peak<=2.25?1:1.08);const launch=club.launch*Math.PI/180,speed=Math.sqrt(carry*9.81/Math.max(.08,Math.sin(launch*2))),dispersion=(100-score)/100*(peak<=2.25?.08:.2),miss=Math.sin(score*3.71+peak)*dispersion;flight={phase:'carry',x:0,y:2,z:.25,vx:Math.sin(aim+miss)*speed,vy:Math.cos(aim+miss)*speed,vz:Math.sin(launch)*speed,trail:[{x:0,y:2,z:.25}],carryYards:0,runStart:null};ballReady=false;ui.carry.textContent='キャリー計測中';setMessage('Point 6・インパクト',`${club.label} を打ちました。キャリー後は着地点からランを表示します。`);}
function yardsFromTee(x,y){return Math.hypot(x,y-2)/.9144;}
function updateBallFlight(dt){if(!flight||flight.phase==='stopped')return;if(flight.phase==='carry'){flight.vz-=9.81*dt;flight.x+=flight.vx*dt;flight.y+=flight.vy*dt;flight.z+=flight.vz*dt;flight.trail.push({x:flight.x,y:flight.y,z:Math.max(0,flight.z)});if(flight.z<=0&&flight.vz<0){flight.z=0;flight.phase='run';flight.carryYards=yardsFromTee(flight.x,flight.y);flight.runStart={x:flight.x,y:flight.y};flight.vx*=.22;flight.vy*=.22;flight.vz=0;ui.carry.textContent=`キャリー ${flight.carryYards.toFixed(0)} yd / ラン計測中`;setMessage('着地・ラン',`キャリー ${flight.carryYards.toFixed(0)} yd。標準フェアウェイの減速で転がります。`,`着地点からのランと最終距離を計測しています。`);}}else if(flight.phase==='run'){const speed=Math.hypot(flight.vx,flight.vy);if(speed<=.18){flight.phase='stopped';const total=yardsFromTee(flight.x,flight.y),run=total-flight.carryYards;ui.carry.textContent=`キャリー ${flight.carryYards.toFixed(0)} yd / ラン ${run.toFixed(0)} yd / 計 ${total.toFixed(0)} yd`;setMessage('停止',`計 ${total.toFixed(0)} yd（キャリー ${flight.carryYards.toFixed(0)} yd、ラン ${run.toFixed(0)} yd）。R または「打ち直す」で次の球を置けます。`,`ボールは停止地点に残ります。`);return;}const nextSpeed=Math.max(0,speed-4.8*dt),scale=nextSpeed/speed;flight.vx*=scale;flight.vy*=scale;flight.x+=flight.vx*dt;flight.y+=flight.vy*dt;flight.z=0;flight.trail.push({x:flight.x,y:flight.y,z:0});}}
function tick(now){const dt=Math.min(.034,(now-last)/1000);last=now;if(holdStart!==null){pose=Math.min(3,(now-holdStart)/260);ui.phase.textContent=`Point ${Math.min(4,Math.floor(pose)+1)}・テイクバック`;}else if(swing){if(swing.phase==='downswing'){const elapsed=now-swing.started;pose=Math.min(5,3+(elapsed/760)*2);ui.phase.textContent=elapsed<380?'Point 5・切り返し':'Point 6・インパクト';if(elapsed>980){if(!swing.hit){swing.hit=true;setMessage('インパクト未入力','Point 6 での二回目の Space が入力されませんでした。「打ち直す」または R で、もう一度試してください。');}swing.phase='follow';swing.followStarted=now;}}else{const elapsed=now-swing.followStarted;pose=Math.min(8,5+elapsed/340);ui.phase.textContent=`Point ${Math.min(9,Math.floor(pose)+1)}・フォロー`;if(elapsed>1100)swing=null;}}updateBallFlight(dt);drawRange();requestAnimationFrame(tick);}
function resetBall(){flight=null;swing=null;holdStart=null;spacePressPhase=null;pose=0;ballReady=true;ui.carry.textContent='—';setMessage('Point 1・アドレス','① Space を長押ししてPoint 1→4　② 離して切り返し　③ Point 6 で Space を一回押してインパクトします。','Point 3付近で止めると安定します。Point 4まで上げると飛距離は増えますが、方向の再現性が下がります。');}
ui.place.addEventListener('click',resetBall);ui.reset.addEventListener('click',resetBall);ui.swing.addEventListener('click',()=>{if(!holdStart&&!swing)startSwing();else if(holdStart)releaseSwing();else attemptImpact();});ui.aim.addEventListener('input',()=>ui.aimValue.textContent=`${Number(ui.aim.value)>0?'+':''}${ui.aim.value}°`);window.addEventListener('keydown',event=>{if(event.code==='Space'&&!event.repeat){event.preventDefault();if(swing?.phase==='downswing'&&!swing.hit){spacePressPhase='impact';attemptImpact();}else if(!swing&&!flight){spacePressPhase='backswing';startSwing();}}if(event.key==='ArrowLeft'){ui.aim.value=Math.max(-18,Number(ui.aim.value)-1);ui.aim.dispatchEvent(new Event('input'));}if(event.key==='ArrowRight'){ui.aim.value=Math.min(18,Number(ui.aim.value)+1);ui.aim.dispatchEvent(new Event('input'));}if(event.key.toLowerCase()==='r')resetBall();});window.addEventListener('keyup',event=>{if(event.code!=='Space')return;event.preventDefault();if(spacePressPhase==='backswing'&&holdStart!==null)releaseSwing();spacePressPhase=null;});window.addEventListener('resize',drawRange);ballReady=false;setMessage('Point 1・アドレス','まず左下の「ボールを置く」を押すと、打てる白い球が出ます。その後、① Space を長押し　② 離して切り返し　③ Point 6 で Space を一回押します。','点線の BALL は素振り用です。白い実球を置いた時だけ打球が飛びます。');requestAnimationFrame(tick);
