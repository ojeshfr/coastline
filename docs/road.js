// The route is an analytic, continuously curving coast road. z decreases as you travel north.
export function roadX(z){return 25*Math.sin(z/158)+10*Math.sin(z/73)+65*Math.sin(z/530);}
export function roadSlope(z){return 25/158*Math.cos(z/158)+10/73*Math.cos(z/73)+65/530*Math.cos(z/530);}
export function roadY(z){return 0;}
