// A separate HUD model reads the scoring state without modifying it.
export class FlowFeedback {
  reset(flow,message='Ready for a clean pass'){
    this.score=flow.score;
    this.streak=flow.streak;
    this.started=flow.time;
    this.until=0;
    this.message=message;
    this.tone='ready';
  }

  sample(flow,roadEligible,collision){
    if(flow.score>this.score){
      this.message='Clean pass +'+(flow.score-this.score);
      this.tone='pass';
      this.until=flow.time+2.6;
      this.started=flow.time;
    }else if(this.streak>0&&flow.streak===0){
      this.message=collision?'Impact: streak ended':!roadEligible?'Off line: streak ended':
        flow.time>=flow.until?'Streak expired':'Streak ended';
      this.tone='break';
      this.until=flow.time+2.6;
    }else if(this.until&&flow.time>=this.until){
      this.message=flow.streak?'Keep the streak':'Ready for a clean pass';
      this.tone='ready';
      this.until=0;
    }
    this.score=flow.score;
    this.streak=flow.streak;
  }

  remaining(flow){
    if(!flow.streak)return 0;
    return Math.round(20*Math.max(0,Math.min(1,(flow.until-flow.time)/
      Math.max(.01,flow.until-this.started))))*5;
  }
}
