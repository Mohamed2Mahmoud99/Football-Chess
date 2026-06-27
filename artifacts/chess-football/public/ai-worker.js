/* Chess Football AI — runs entirely in a Web Worker (off the main thread) */

const ROWS=8,COLS=8;
const P1_GOAL_ROW=0,P2_GOAL_ROW=7;
const GOAL_COLS=[3,4];
const PIECE_VAL={K:0,Q:950,R:500,B:330,N:320,P:100};
const PST_CENTER=(r,c)=>Math.max(0,3-Math.min(r,7-r,c,7-c))*8;

let G={board:[],ball:{r:4,c:3},carrier:null,turn:'p1',aiTeam:'p2',aiDifficulty:'easy'};
let _evalOverride=null; // swapped to bot-specific fn during search

function inB(r,c){return r>=0&&r<ROWS&&c>=0&&c<COLS;}
function pieceAt(r,c){return G.board[r][c]?.piece||null;}
function teamAt(r,c){return G.board[r]?.[c]?.piece?.team||null;}

function getMoves(r,c){
  const pc=pieceAt(r,c);if(!pc)return[];
  const{type,team}=pc;const mv=[];
  const slide=(dr,dc)=>{let rr=r+dr,cc=c+dc;while(inB(rr,cc)){const t=teamAt(rr,cc);if(t===team)break;mv.push({r:rr,c:cc});if(t)break;rr+=dr;cc+=dc;}};
  const step=(dr,dc)=>{const rr=r+dr,cc=c+dc;if(!inB(rr,cc))return;const t=teamAt(rr,cc);if(!t||t!==team)mv.push({r:rr,c:cc});};
  switch(type){
    case'K':for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++)if(dr||dc)step(dr,dc);break;
    case'Q':for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++)if(dr||dc)slide(dr,dc);break;
    case'R':slide(-1,0);slide(1,0);slide(0,-1);slide(0,1);break;
    case'B':slide(-1,-1);slide(-1,1);slide(1,-1);slide(1,1);break;
    case'N':for(const[dr,dc]of[[-2,-1],[-2,1],[2,-1],[2,1],[-1,-2],[-1,2],[1,-2],[1,2]]){const rr=r+dr,cc=c+dc;if(inB(rr,cc)){const t=teamAt(rr,cc);if(!t||t!==team)mv.push({r:rr,c:cc});}}break;
    case'P':{const dir=team==='p1'?-1:1;const rr=r+dir;if(inB(rr,c)&&!pieceAt(rr,c))mv.push({r:rr,c});const startRow=team==='p1'?6:1;if(r===startRow&&inB(r+2*dir,c)&&!pieceAt(rr,c)&&!pieceAt(r+2*dir,c))mv.push({r:r+2*dir,c});for(const dc of[-1,1]){if(!inB(rr,c+dc))continue;if(teamAt(rr,c+dc)&&teamAt(rr,c+dc)!==team)mv.push({r:rr,c:c+dc});}break;}
  }
  return mv;
}

function getPassTargets(r,c){
  const pc=pieceAt(r,c);if(!pc)return[];
  const{type,team}=pc;const mv=[];
  const slide=(dr,dc)=>{let rr=r+dr,cc=c+dc;while(inB(rr,cc)){mv.push({r:rr,c:cc});if(teamAt(rr,cc))break;rr+=dr;cc+=dc;}};
  const step=(dr,dc)=>{const rr=r+dr,cc=c+dc;if(inB(rr,cc))mv.push({r:rr,c:cc});};
  switch(type){
    case'K':for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++)if(dr||dc)step(dr,dc);break;
    case'Q':for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++)if(dr||dc)slide(dr,dc);break;
    case'R':slide(-1,0);slide(1,0);slide(0,-1);slide(0,1);break;
    case'B':slide(-1,-1);slide(-1,1);slide(1,-1);slide(1,1);break;
    case'N':for(const[dr,dc]of[[-2,-1],[-2,1],[2,-1],[2,1],[-1,-2],[-1,2],[1,-2],[1,2]]){const rr=r+dr,cc=c+dc;if(inB(rr,cc))mv.push({r:rr,c:cc});}break;
    case'P':{const dir=team==='p1'?-1:1;const rr=r+dir;if(inB(rr,c))mv.push({r:rr,c});for(const dc of[-1,1])if(inB(rr,c+dc))mv.push({r:rr,c:c+dc});break;}
  }
  return mv.filter(m=>!(m.r===r&&m.c===c));
}

function getAllMoves(team){
  const moves=[];
  for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
    if(G.board[r][c].piece?.team===team){
      for(const m of getMoves(r,c))moves.push({fr:r,fc:c,tr:m.r,tc:m.c,type:'move'});
    }
  }
  if(G.carrier&&G.board[G.carrier.r]?.[G.carrier.c]?.piece?.team===team){
    for(const m of getPassTargets(G.carrier.r,G.carrier.c))
      moves.push({fr:G.carrier.r,fc:G.carrier.c,tr:m.r,tc:m.c,type:'pass'});
  }
  return moves;
}

function distToGoal(r,c,team){
  const gr=team==='p1'?P1_GOAL_ROW:P2_GOAL_ROW;
  return Math.abs(r-gr)+Math.min(...GOAL_COLS.map(gc=>Math.abs(c-gc)));
}

function evaluate(aiTeam){
  if(_evalOverride) return _evalOverride(aiTeam);
  const opp=aiTeam==='p1'?'p2':'p1';
  const aiGoal=aiTeam==='p1'?P1_GOAL_ROW:P2_GOAL_ROW;
  const oppGoal=aiTeam==='p1'?P2_GOAL_ROW:P1_GOAL_ROW;
  let score=0;

  const aiHasBall=G.carrier&&G.board[G.carrier.r]?.[G.carrier.c]?.piece?.team===aiTeam;
  const oppHasBall=G.carrier&&G.board[G.carrier.r]?.[G.carrier.c]?.piece?.team===opp;

  if(aiHasBall){
    score+=800;
    const d=distToGoal(G.carrier.r,G.carrier.c,aiTeam);
    score+=(12-d)*150;
    // Huge bonus: carrier has a LEGAL direct-move into the goal right now
    const carrierMoves=getMoves(G.carrier.r,G.carrier.c);
    if(carrierMoves.some(m=>m.r===aiGoal&&GOAL_COLS.includes(m.c)))score+=30000;
    // Bonus: carrier can pass directly to goal
    const pts=getPassTargets(G.carrier.r,G.carrier.c);
    for(const pt of pts){
      if(pt.r===aiGoal&&GOAL_COLS.includes(pt.c))score+=5000;
      const ally=G.board[pt.r]?.[pt.c]?.piece;
      if(ally&&ally.team===aiTeam){const d2=distToGoal(pt.r,pt.c,aiTeam);score+=(10-d2)*50;}
    }
    // Bonus: ally piece within 1 move of goal (set up a pass)
    for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
      if(G.board[r][c].piece?.team===aiTeam&&!(r===G.carrier.r&&c===G.carrier.c)){
        if(distToGoal(r,c,aiTeam)<=1)score+=1500;
      }
    }
  } else if(oppHasBall){
    score-=800;
    const d=distToGoal(G.carrier.r,G.carrier.c,opp);
    score-=(12-d)*150;
    // Large penalty: opponent carrier can score right now — prioritize defense
    const oppCarrierMoves=getMoves(G.carrier.r,G.carrier.c);
    if(oppCarrierMoves.some(m=>m.r===oppGoal&&GOAL_COLS.includes(m.c)))score-=30000;
    const pts=getPassTargets(G.carrier.r,G.carrier.c);
    for(const pt of pts){if(pt.r===oppGoal&&GOAL_COLS.includes(pt.c))score-=5000;}
    let tacklers=0;
    for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
      if(G.board[r][c].piece?.team===aiTeam){
        if(getMoves(r,c).some(m=>m.r===G.carrier.r&&m.c===G.carrier.c))tacklers++;
      }
    }
    score+=tacklers*200;
  } else {
    const{r:br,c:bc}=G.ball;
    let myD=999,oppD=999;
    for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
      const p=G.board[r][c].piece;if(!p)continue;
      const d=Math.abs(r-br)+Math.abs(c-bc);
      if(p.team===aiTeam&&d<myD)myD=d;
      else if(p.team===opp&&d<oppD)oppD=d;
    }
    score+=(oppD-myD)*60;
    if(myD<oppD)score+=300;
    for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
      if(G.board[r][c].piece?.team===aiTeam){
        if(getMoves(r,c).some(m=>m.r===br&&m.c===bc))score+=200;
      }
    }
  }

  for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
    const p=G.board[r][c].piece;if(!p)continue;
    const v=PIECE_VAL[p.type];const pst=PST_CENTER(r,c);
    if(p.team===aiTeam){score+=v+pst;}else{score-=v+pst;}
  }

  let myMob=0,oppMob=0;
  for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
    const p=G.board[r][c].piece;if(!p)continue;
    const mob=getMoves(r,c).length;
    if(p.team===aiTeam)myMob+=mob;else oppMob+=mob;
  }
  score+=(myMob-oppMob)*3;

  for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
    const p=G.board[r][c].piece;if(!p)continue;
    if(p.type==='K')continue;
    const adv=aiTeam==='p1'?(ROWS-1-r):r;
    if(p.team===aiTeam)score+=adv*5;else score-=adv*5;
  }

  let aiKingR=-1,aiKingC=-1,oppKingR=-1,oppKingC=-1;
  for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
    const p=G.board[r][c].piece;
    if(p?.type==='K'){if(p.team===aiTeam){aiKingR=r;aiKingC=c;}else{oppKingR=r;oppKingC=c;}}
  }
  if(oppKingR>=0){
    for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
      if(G.board[r][c].piece?.team===aiTeam){
        if(getMoves(r,c).some(m=>m.r===oppKingR&&m.c===oppKingC))score+=400;
      }
    }
  }
  if(aiKingR>=0){
    for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
      if(G.board[r][c].piece?.team===opp){
        if(getMoves(r,c).some(m=>m.r===aiKingR&&m.c===aiKingC))score-=400;
      }
    }
  }
  return score;
}

// ── Bot 1: Striker ─────────────────────────────────────────────────────────
// Pure attacker — hyper-values goal proximity, ignores material loss,
// advances carrier at all costs. Rushes the ball to goal every turn.
function evaluateStriker(aiTeam){
  const opp=aiTeam==='p1'?'p2':'p1';
  const aiGoal=aiTeam==='p1'?P1_GOAL_ROW:P2_GOAL_ROW;
  const oppGoal=aiTeam==='p1'?P2_GOAL_ROW:P1_GOAL_ROW;
  let score=0;
  const aiHasBall=G.carrier&&G.board[G.carrier.r]?.[G.carrier.c]?.piece?.team===aiTeam;
  const oppHasBall=G.carrier&&G.board[G.carrier.r]?.[G.carrier.c]?.piece?.team===opp;
  if(aiHasBall){
    score+=1000;
    const d=distToGoal(G.carrier.r,G.carrier.c,aiTeam);
    score+=(12-d)*280;
    const cm=getMoves(G.carrier.r,G.carrier.c);
    if(cm.some(m=>m.r===aiGoal&&GOAL_COLS.includes(m.c)))score+=50000;
    const pts=getPassTargets(G.carrier.r,G.carrier.c);
    for(const pt of pts){
      if(pt.r===aiGoal&&GOAL_COLS.includes(pt.c))score+=8000;
      const ptD=distToGoal(pt.r,pt.c,aiTeam);
      if(ptD<d)score+=(d-ptD)*120;
    }
    for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
      if(G.board[r][c].piece?.team===aiTeam&&!(r===G.carrier.r&&c===G.carrier.c)){
        const d2=distToGoal(r,c,aiTeam);
        if(d2<=2)score+=2000;else if(d2<=4)score+=500;
      }
    }
  } else if(oppHasBall){
    score-=700;
    const d=distToGoal(G.carrier.r,G.carrier.c,opp);
    score-=(12-d)*160;
    const om=getMoves(G.carrier.r,G.carrier.c);
    if(om.some(m=>m.r===oppGoal&&GOAL_COLS.includes(m.c)))score-=50000;
    let tacklers=0;
    for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
      if(G.board[r][c].piece?.team===aiTeam&&getMoves(r,c).some(m=>m.r===G.carrier.r&&m.c===G.carrier.c))tacklers++;
    }
    score+=tacklers*80;
  } else {
    const{r:br,c:bc}=G.ball;
    let myBestD=999;
    for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
      const p=G.board[r][c].piece;if(!p||p.team!==aiTeam)continue;
      const d=Math.abs(r-br)+Math.abs(c-bc);
      if(d<myBestD)myBestD=d;
    }
    score-=myBestD*120;
  }
  for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
    const p=G.board[r][c].piece;if(!p)continue;
    if(p.team===aiTeam)score+=PIECE_VAL[p.type]*0.25;
    else score-=PIECE_VAL[p.type]*0.25;
  }
  for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
    const p=G.board[r][c].piece;if(!p)continue;
    const adv=aiTeam==='p1'?(ROWS-1-r):r;
    if(p.team===aiTeam)score+=adv*18;else score-=adv*8;
  }
  return score;
}

// ── Bot 2: Tactician ───────────────────────────────────────────────────────
// Chess grandmaster — values piece count, mobility, passing options, and
// king safety. Sets up the perfect position before delivering the final blow.
function evaluateTactician(aiTeam){
  const opp=aiTeam==='p1'?'p2':'p1';
  const aiGoal=aiTeam==='p1'?P1_GOAL_ROW:P2_GOAL_ROW;
  const oppGoal=aiTeam==='p1'?P2_GOAL_ROW:P1_GOAL_ROW;
  let score=0;
  const aiHasBall=G.carrier&&G.board[G.carrier.r]?.[G.carrier.c]?.piece?.team===aiTeam;
  const oppHasBall=G.carrier&&G.board[G.carrier.r]?.[G.carrier.c]?.piece?.team===opp;
  if(aiHasBall){
    score+=800;
    const d=distToGoal(G.carrier.r,G.carrier.c,aiTeam);
    score+=(12-d)*90;
    const cm=getMoves(G.carrier.r,G.carrier.c);
    if(cm.some(m=>m.r===aiGoal&&GOAL_COLS.includes(m.c)))score+=30000;
    const pts=getPassTargets(G.carrier.r,G.carrier.c);
    score+=pts.length*80;
    for(const pt of pts){
      if(pt.r===aiGoal&&GOAL_COLS.includes(pt.c))score+=5000;
      const ally=G.board[pt.r]?.[pt.c]?.piece;
      if(ally&&ally.team===aiTeam){const d2=distToGoal(pt.r,pt.c,aiTeam);score+=(10-d2)*70;}
    }
    for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
      if(G.board[r][c].piece?.team===opp&&getMoves(r,c).some(m=>m.r===G.carrier.r&&m.c===G.carrier.c))score-=350;
      if(G.board[r][c].piece?.team===aiTeam&&!(r===G.carrier.r&&c===G.carrier.c)&&distToGoal(r,c,aiTeam)<=1)score+=2000;
    }
  } else if(oppHasBall){
    score-=800;
    const d=distToGoal(G.carrier.r,G.carrier.c,opp);
    score-=(12-d)*150;
    const om=getMoves(G.carrier.r,G.carrier.c);
    if(om.some(m=>m.r===oppGoal&&GOAL_COLS.includes(m.c)))score-=30000;
    let tacklers=0;
    for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
      if(G.board[r][c].piece?.team===aiTeam&&getMoves(r,c).some(m=>m.r===G.carrier.r&&m.c===G.carrier.c))tacklers++;
    }
    score+=tacklers*300;
  } else {
    const{r:br,c:bc}=G.ball;
    let myD=999,oppD=999;
    for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
      const p=G.board[r][c].piece;if(!p)continue;
      const d=Math.abs(r-br)+Math.abs(c-bc);
      if(p.team===aiTeam&&d<myD)myD=d;else if(p.team===opp&&d<oppD)oppD=d;
    }
    score+=(oppD-myD)*80;if(myD<oppD)score+=400;
  }
  for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
    const p=G.board[r][c].piece;if(!p)continue;
    const v=PIECE_VAL[p.type]*1.8;const pst=PST_CENTER(r,c);
    if(p.team===aiTeam){score+=v+pst*3;}else{score-=v+pst*3;}
  }
  let myMob=0,oppMob=0;
  for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
    const p=G.board[r][c].piece;if(!p)continue;
    const mob=getMoves(r,c).length;
    if(p.team===aiTeam)myMob+=mob;else oppMob+=mob;
  }
  score+=(myMob-oppMob)*10;
  let aiKR=-1,aiKC=-1,opKR=-1,opKC=-1;
  for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
    const p=G.board[r][c].piece;
    if(p?.type==='K'){if(p.team===aiTeam){aiKR=r;aiKC=c;}else{opKR=r;opKC=c;}}
  }
  if(opKR>=0)for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
    if(G.board[r][c].piece?.team===aiTeam&&getMoves(r,c).some(m=>m.r===opKR&&m.c===opKC))score+=600;
  }
  if(aiKR>=0)for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
    if(G.board[r][c].piece?.team===opp&&getMoves(r,c).some(m=>m.r===aiKR&&m.c===aiKC))score-=600;
  }
  return score;
}

function orderMoves(moves,team){
  const goalRow=team==='p1'?P1_GOAL_ROW:P2_GOAL_ROW;
  const isCarrying=G.carrier&&G.board[G.carrier.r]?.[G.carrier.c]?.piece?.team===team;
  return moves.map(mv=>{
    let pri=0;
    // Only an immediate goal if the piece carrying the ball moves to the goal square
    if(isCarrying&&G.carrier.r===mv.fr&&G.carrier.c===mv.fc&&mv.tr===goalRow&&GOAL_COLS.includes(mv.tc))pri+=100000;
    const tgt=G.board[mv.tr]?.[mv.tc]?.piece;
    if(tgt?.type==='K')pri+=90000;
    if(tgt&&tgt.team!==team)pri+=PIECE_VAL[tgt.type]||0;
    if(!G.carrier&&G.ball.r===mv.tr&&G.ball.c===mv.tc)pri+=5000;
    if(G.carrier&&G.carrier.r===mv.fr&&G.carrier.c===mv.fc){
      pri+=1000+(team==='p1'?(mv.fr-mv.tr):(mv.tr-mv.fr))*200;
    }
    if(mv.type==='pass'&&mv.tr===goalRow&&GOAL_COLS.includes(mv.tc))pri+=80000;
    return{...mv,pri};
  }).sort((a,b)=>b.pri-a.pri);
}

function cloneState(){
  return{
    board:G.board.map(row=>row.map(cell=>({piece:cell.piece?{...cell.piece}:null}))),
    ball:{...G.ball},
    carrier:G.carrier?{...G.carrier}:null,
    turn:G.turn
  };
}
function restoreState(s){G.board=s.board;G.ball=s.ball;G.carrier=s.carrier;G.turn=s.turn;}

function applyMoveToState(fr,fc,tr,tc){
  const pc=G.board[fr][fc].piece;if(!pc)return false;
  const tgt=G.board[tr][tc].piece;
  if(tgt&&tgt.type==='K')return'king';
  const wasCarryingBefore=G.carrier&&G.carrier.r===fr&&G.carrier.c===fc;
  if(G.carrier&&G.carrier.r===tr&&G.carrier.c===tc){G.carrier=null;G.ball={r:tr,c:tc};}
  G.board[tr][tc].piece=pc;G.board[fr][fc].piece=null;
  if(G.carrier&&G.carrier.r===fr&&G.carrier.c===fc){G.carrier={r:tr,c:tc};G.ball={r:tr,c:tc};}
  if(!G.carrier&&G.ball.r===tr&&G.ball.c===tc)G.carrier={r:tr,c:tc};
  if(pc.type==='P'){
    if((pc.team==='p1'&&tr===0)||(pc.team==='p2'&&tr===7))G.board[tr][tc].piece={type:'Q',team:pc.team};
  }
  // Goal only counts if the piece was already carrying the ball before this move
  const goalRow=pc.team==='p1'?P1_GOAL_ROW:P2_GOAL_ROW;
  if(wasCarryingBefore&&G.carrier&&G.carrier.r===tr&&G.carrier.c===tc&&G.board[tr][tc].piece?.team===pc.team){
    if(tr===goalRow&&GOAL_COLS.includes(tc))return'goal';
  }
  return true;
}

function applyPassToState(fr,fc,tr,tc){
  const pc=G.board[fr][fc].piece;if(!pc||!G.carrier||G.carrier.r!==fr||G.carrier.c!==fc)return false;
  const tgt=G.board[tr][tc].piece;
  if(tgt&&tgt.team!==pc.team){G.carrier={r:tr,c:tc};G.ball={r:tr,c:tc};return'intercept';}
  G.ball={r:tr,c:tc};G.carrier=tgt?{r:tr,c:tc}:null;
  const goalRow=pc.team==='p1'?P1_GOAL_ROW:P2_GOAL_ROW;
  if(G.carrier&&tr===goalRow&&GOAL_COLS.includes(tc))return'goal';
  return true;
}

function isLoudMove(mv,team){
  const goalRow=team==='p1'?P1_GOAL_ROW:P2_GOAL_ROW;
  // Only a "goal" loud move if the carrier itself is heading there
  const isCarrier=G.carrier&&G.carrier.r===mv.fr&&G.carrier.c===mv.fc;
  if(isCarrier&&mv.tr===goalRow&&GOAL_COLS.includes(mv.tc))return true;
  const tgt=G.board[mv.tr]?.[mv.tc]?.piece;
  if(tgt)return true;
  if(mv.type==='pass')return true;
  return false;
}

function quiesce(alpha,beta,maximizing,aiTeam,qdepth){
  const standPat=evaluate(aiTeam);
  if(qdepth<=0)return standPat;
  if(maximizing){if(standPat>=beta)return beta;if(standPat>alpha)alpha=standPat;}
  else{if(standPat<=alpha)return alpha;if(standPat<beta)beta=standPat;}
  const team=maximizing?aiTeam:(aiTeam==='p1'?'p2':'p1');
  const moves=getAllMoves(team).filter(mv=>isLoudMove(mv,team));
  const ordered=orderMoves(moves,team);
  for(const mv of ordered.slice(0,8)){
    const snap=cloneState();
    const res=mv.type==='pass'?applyPassToState(mv.fr,mv.fc,mv.tr,mv.tc):applyMoveToState(mv.fr,mv.fc,mv.tr,mv.tc);
    if(res===false){restoreState(snap);continue;}
    let score;
    if(res==='goal')score=maximizing?999999:-999999;
    else if(res==='king')score=maximizing?900000:-900000;
    else score=quiesce(alpha,beta,!maximizing,aiTeam,qdepth-1);
    restoreState(snap);
    if(maximizing){if(score>alpha)alpha=score;if(alpha>=beta)return beta;}
    else{if(score<beta)beta=score;if(beta<=alpha)return alpha;}
  }
  return maximizing?alpha:beta;
}

function alphaBetaQ(depth,alpha,beta,maximizing,aiTeam){
  const team=maximizing?aiTeam:(aiTeam==='p1'?'p2':'p1');
  if(depth===0)return{score:quiesce(alpha,beta,maximizing,aiTeam,4),move:null};
  const moves=getAllMoves(team);
  if(!moves.length)return{score:evaluate(aiTeam),move:null};
  const ordered=orderMoves(moves,team);
  let bestMove=ordered[0];
  if(maximizing){
    let best=-Infinity;
    for(const mv of ordered){
      const snap=cloneState();
      const res=mv.type==='pass'?applyPassToState(mv.fr,mv.fc,mv.tr,mv.tc):applyMoveToState(mv.fr,mv.fc,mv.tr,mv.tc);
      if(res===false){restoreState(snap);continue;}
      let score;
      if(res==='goal')score=999999-(10-depth)*100;
      else if(res==='king')score=900000-(10-depth)*100;
      else if(res==='intercept'){const r2=alphaBetaQ(depth-1,alpha,beta,false,aiTeam);score=r2.score-50;}
      else{const r2=alphaBetaQ(depth-1,alpha,beta,false,aiTeam);score=r2.score;}
      restoreState(snap);
      if(score>best){best=score;bestMove=mv;}
      alpha=Math.max(alpha,best);
      if(beta<=alpha)break;
    }
    return{score:best,move:bestMove};
  } else {
    let best=Infinity;
    for(const mv of ordered){
      const snap=cloneState();
      const res=mv.type==='pass'?applyPassToState(mv.fr,mv.fc,mv.tr,mv.tc):applyMoveToState(mv.fr,mv.fc,mv.tr,mv.tc);
      if(res===false){restoreState(snap);continue;}
      let score;
      if(res==='goal')score=-999999+(10-depth)*100;
      else if(res==='king')score=-900000+(10-depth)*100;
      else if(res==='intercept'){const r2=alphaBetaQ(depth-1,alpha,beta,true,aiTeam);score=r2.score+50;}
      else{const r2=alphaBetaQ(depth-1,alpha,beta,true,aiTeam);score=r2.score;}
      restoreState(snap);
      if(score<best){best=score;bestMove=mv;}
      beta=Math.min(beta,best);
      if(beta<=alpha)break;
    }
    return{score:best,move:bestMove};
  }
}

function iterativeDeepen(team,timeBudgetMs){
  const start=Date.now();
  let bestMove=null,bestScore=-Infinity;
  for(let depth=2;depth<=8;depth++){
    if(Date.now()-start>timeBudgetMs)break;
    const result=alphaBetaQ(depth,-Infinity,Infinity,true,team);
    if(result.move){bestMove=result.move;bestScore=result.score;}
    if(bestScore>=990000)break;
  }
  return bestMove;
}

function mediumBestMove(team){
  const all=orderMoves(getAllMoves(team),team);
  if(!all.length)return null;
  let best=-Infinity,bestMv=null;
  for(const mv of all){
    const snap=cloneState();
    const res=mv.type==='pass'?applyPassToState(mv.fr,mv.fc,mv.tr,mv.tc):applyMoveToState(mv.fr,mv.fc,mv.tr,mv.tc);
    if(res===false){restoreState(snap);continue;}
    const s=res==='goal'?99999:res==='king'?90000:evaluate(team);
    restoreState(snap);
    if(s>best){best=s;bestMv=mv;}
  }
  return bestMv;
}

/* ── Per-position analysis ── */
function analyzePosition(board,ball,carrier,turn,playedMove){
  G.board=board;G.ball=ball;G.carrier=carrier;G.turn=turn;
  const team=turn,opp=team==='p1'?'p2':'p1';

  // Snapshot the pre-move evaluation so we can detect material sacrifice
  // (if the played move makes our immediate position look worse than it was)
  const preEval=evaluate(team);

  // Order moves upfront so alpha-beta pruning works better
  const moves=orderMoves(getAllMoves(team),team);
  if(!moves.length)return{cpl:0,classification:'best'};

  let bestScore=-Infinity,playedScore=null,nonLosing=0;
  let playedD1sc=null;

  for(const mv of moves){
    const snap=cloneState();
    const res=mv.type==='pass'?applyPassToState(mv.fr,mv.fc,mv.tr,mv.tc):applyMoveToState(mv.fr,mv.fc,mv.tr,mv.tc);
    if(res===false){restoreState(snap);continue;}
    let sc,d1sc;
    if(res==='goal'||res==='king'){
      sc=99999;d1sc=99999;
    } else {
      d1sc=evaluate(team);
      // Depth-2 opponent response
      const r2=alphaBetaQ(2,-Infinity,Infinity,true,opp);
      sc=-r2.score;
    }
    restoreState(snap);
    if(sc>-90000)nonLosing++;
    if(sc>bestScore)bestScore=sc;
    const isP=mv.fr===playedMove.fr&&mv.fc===playedMove.fc&&mv.tr===playedMove.tr&&mv.tc===playedMove.tc&&mv.type===playedMove.type;
    if(isP){playedScore=sc;playedD1sc=d1sc;}
    if(bestScore>=99999&&playedScore!==null)break;
  }

  if(playedScore===null)playedScore=bestScore;
  if(playedD1sc===null)playedD1sc=preEval;
  const cpl=Math.max(0,bestScore-playedScore);

  // ── Classification definitions ──────────────────────────────────────────

  // ONLY: the sole non-losing option — must play it to stay winning/drawing
  const isOnly=nonLosing===1&&playedScore>-90000;

  // BRILLIANT: sacrifice a piece to get more advantages in the NEXT moves.
  // Detection: the move makes the IMMEDIATE position look worse compared to
  // where we started (we gave up material / a piece is now hanging), but the
  // DEEPER search confirms it leads to a better future (it is close to best).
  //   • playedD1sc < preEval - 80  → position looks worse right after the move
  //     (a pawn sacrifice = ~100 pts, knight/bishop ~320, rook ~500)
  //   • cpl <= 80                  → still close to the engine's best choice
  //   • playedScore > preEval - 50 → the future (with opp response) is at least
  //     as good as where we started — we gained back what we gave up
  const isSacrifice = playedD1sc < preEval - 80;
  const futureImproves = playedScore >= preEval - 50;
  const isBrilliant = isSacrifice && futureImproves && cpl <= 80;

  // BEST: the single optimal move in the position
  const isBest=cpl<=10;

  // EXCELLENT: very close to best, minimal loss of advantage
  const isExcellent=cpl<=60;

  // GOOD: a reasonable move but not the best available
  const isGood=cpl<=180;

  // BLUNDER: you were about to win (bestScore ≥ 200) and threw it away
  const isBlunder=cpl>=350&&bestScore>=200;

  // MISS: you missed a move that gives a clear advantage (bestScore ≥ 100)
  const isMiss=cpl>=150&&bestScore>=100;

  let classification;
  if(isOnly)           classification='only';
  else if(isBrilliant) classification='brilliant';
  else if(isBest)      classification='best';
  else if(isExcellent) classification='excellent';
  else if(isGood)      classification='good';
  else if(isBlunder)   classification='blunder';
  else if(isMiss)      classification='miss';
  else                 classification='good';

  return{cpl,classification};
}

self.onmessage=function(e){
  // Analyze request
  if(e.data&&e.data.type==='analyze'){
    const positions=e.data.positions;
    const total=positions.length;
    const results=[];
    for(let i=0;i<total;i++){
      const pos=positions[i];
      results.push(analyzePosition(pos.board,pos.ball,pos.carrier,pos.team,pos.move));
      // Send progress every 3 positions so the UI stays responsive
      if((i+1)%3===0||(i+1)===total){
        self.postMessage({type:'analyze_progress',done:i+1,total});
      }
    }
    self.postMessage({type:'analyze',results});
    return;
  }

  const{board,ball,carrier,turn,aiTeam,aiDifficulty}=e.data;
  G.board=board;G.ball=ball;G.carrier=carrier;G.turn=turn;G.aiTeam=aiTeam;G.aiDifficulty=aiDifficulty;

  // ── Zero-search override: ALWAYS take an immediate goal move ─────────
  // If the carrier has a legal move or pass directly into the goal cell,
  // take it instantly — no minimax needed. This fixes the "dancing near goal" bug.
  {
    const _gr=aiTeam==='p1'?P1_GOAL_ROW:P2_GOAL_ROW;
    if(G.carrier&&G.board[G.carrier.r]?.[G.carrier.c]?.piece?.team===aiTeam){
      const cr=G.carrier.r,cc=G.carrier.c;
      for(const m of getMoves(cr,cc)){
        if(m.r===_gr&&GOAL_COLS.includes(m.c)){
          self.postMessage({move:{fr:cr,fc:cc,tr:m.r,tc:m.c,type:'move'}});
          return;
        }
      }
      for(const m of getPassTargets(cr,cc)){
        if(m.r===_gr&&GOAL_COLS.includes(m.c)){
          self.postMessage({move:{fr:cr,fc:cc,tr:m.r,tc:m.c,type:'pass'}});
          return;
        }
      }
    }
  }

  let mv=null;
  try{
    if(aiDifficulty==='easy'){
      const all=getAllMoves(aiTeam);
      if(all.length)mv=all[Math.floor(Math.random()*all.length)];
    } else if(aiDifficulty==='medium'){
      if(Math.random()<0.40){
        const all=getAllMoves(aiTeam);
        if(all.length)mv=all[Math.floor(Math.random()*all.length)];
      } else {
        mv=mediumBestMove(aiTeam);
      }
    } else if(aiDifficulty==='hard'){
      mv=iterativeDeepen(aiTeam,350);
      if(!mv)mv=orderMoves(getAllMoves(aiTeam),aiTeam)[0]||null;
    } else if(aiDifficulty==='striker'){
      _evalOverride=evaluateStriker;
      mv=iterativeDeepen(aiTeam,1000);
      _evalOverride=null;
      if(!mv)mv=orderMoves(getAllMoves(aiTeam),aiTeam)[0]||null;
    } else if(aiDifficulty==='tactician'){
      _evalOverride=evaluateTactician;
      mv=iterativeDeepen(aiTeam,1000);
      _evalOverride=null;
      if(!mv)mv=orderMoves(getAllMoves(aiTeam),aiTeam)[0]||null;
    } else {
      mv=iterativeDeepen(aiTeam,900);
      if(!mv)mv=orderMoves(getAllMoves(aiTeam),aiTeam)[0]||null;
    }
  } catch(err){
    mv=null;
  }
  self.postMessage({move:mv});
};
