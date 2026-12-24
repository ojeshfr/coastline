// Analytic continuous coast road. z decreases as you travel north.
// roadSlope = dx/dz (retain the horizontal steering/lane convention).
// roadGrade = dy/dz; cross-grade is zero, therefore y is independent of x.
// Maximum grade is .04375 (4.375% even before horizontal curve correction).
// All lengths are in metres. No speed, lane-width or collision multipliers.
export function roadX(z){return 25*Math.sin(z/158)+10*Math.sin(z/73)+65*Math.sin(z/530);}
export function roadSlope(z){return 25/158*Math.cos(z/158)+10/73*Math.cos(z/73)+65/530*Math.cos(z/530);}
export function roadY(z){return 7.5*(1-Math.cos(z/240))+2*(1-Math.cos(z/160));}
export function roadGrade(z){return 7.5/240*Math.sin(z/240)+2/160*Math.sin(z/160);}
export function roadMetric(z){return Math.hypot(1,roadSlope(z),roadGrade(z));}
// A local -Z-forward vehicle with YXZ Euler order follows the road-plane
// tangent and normal even while yaw differs from the analytic centreline.
// Set rotation.set(roadPitch(z,heading),heading,roadRoll(z,heading),'YXZ').
export function roadPitch(z,heading){return Math.atan(-roadGrade(z)*Math.cos(heading));}
export function roadRoll(z,heading){const g=roadGrade(z);return Math.asin(-g*Math.sin(heading)/Math.hypot(1,g));}
