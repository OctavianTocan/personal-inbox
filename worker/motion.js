/**
 * Inbox's layout uses a physical motion vocabulary which informs
 * the response, but a document-height spring must never overshoot.
 *
 * Invariant: measure layout coordinates (not painted/transformed rectangles),
 * read every target before writing any height, and leave the summary's rail
 * in place. A fold never changes width or translates the page.
 */
const MOVE = { omega: 19.494, damping: 0.8 };
const MOVE_FAST = { omega: 28.284, damping: 0.6 };
const REST = { omega: 19.494, damping: 1 };
const FADE = { omega: 40, damping: 1 };
const FADE_FAST = { omega: 61.644, damping: 1 };

function advance(position, velocity, target, time, {omega, damping}) {
  const displacement = position - target;
  if (damping === 1) {
    const b = velocity + omega * displacement;
    const decay = Math.exp(-omega * time);
    return [target + (displacement + b * time) * decay, (velocity - omega * b * time) * decay];
  }
  const w = omega * Math.sqrt(1 - damping * damping), a = omega * damping;
  const b = (velocity + a * displacement) / w;
  const c = Math.cos(w * time), s = Math.sin(w * time), decay = Math.exp(-a * time);
  return [target + decay * (displacement * c + b * s), decay * ((-a * displacement + b * w) * c + (-a * b - displacement * w) * s)];
}

// A direction change brakes at the painted height, rather than first moving
// farther away. The next frame is bounded to the interval between it and the
// current target. Large folds and changing text metrics cannot ring or rebound.
function bounded(position, velocity, target, dt) {
  if (position === target) return [target, 0];
  const direction = Math.sign(target - position);
  if (Math.sign(velocity) !== direction) velocity = 0;
  const [next, speed] = advance(position, velocity, target, dt, REST);
  if ((next - position) * direction < 0) return [position, 0];
  if ((target - next) * direction <= 0) return [target, 0];
  return [next, speed];
}
const round = value => Math.round(value * 10000) / 10000;
function springFrames(spring, duration, frame) {
  const steps = Math.ceil(duration / 16);
  return Array.from({length: steps + 1}, (_, i) => {
    const offset = i / steps;
    const p = i === steps ? 1 : advance(0, 0, 1, duration * offset / 1000, spring)[0];
    return {offset, ...frame(p)};
  });
}
const directSummary = details => Array.from(details.children).find(el => el.tagName === 'SUMMARY');
const directBody = details => Array.from(details.children).filter(el => el.tagName !== 'SUMMARY');
const px = value => parseFloat(value) || 0;

// Details is a positioned flow-root. offsetTop and offsetHeight measure the
// actual untransformed border boxes; even a descendant's animated opacity or
// decorative icon transform cannot change its ancestor's measured target.
function measure(details, closing) {
  const summary = directSummary(details);
  const style = getComputedStyle(details);
  const children = closing ? [summary] : [summary, ...directBody(details)];
  let edge = px(style.paddingTop);
  for (const child of children) {
    if (!child || getComputedStyle(child).display === 'none') continue;
    let top = child.offsetTop, parent = child.offsetParent;
    while (parent && parent !== details) { top += parent.offsetTop; parent = parent.offsetParent; }
    if (parent !== details) continue; // a positioned out-of-flow child is not content
    edge = Math.max(edge, top + child.offsetHeight + px(getComputedStyle(child).marginBottom));
  }
  return Math.max(0, edge + px(style.paddingBottom) + px(style.borderTopWidth) + px(style.borderBottomWidth));
}

// The closed header can have slightly different metrics (for example during
// text scaling). Read the exact native closed height once at close start.
// Restore every presentation property synchronously before any frame paints.
function measureClosed(details){
  const previous={open:details.open,height:details.style.height,motion:details.dataset.motion,closing:details.hasAttribute('data-motion-closing')};
  // The synchronous layout read can temporarily shrink the scroll range.
  // Preserve the actual pane's offset before that read and restore the old
  // geometry and offset together so there is no invisible clamp-and-jump.
  const scroller=details.closest('.pane-scroll')||details.ownerDocument.scrollingElement;
  const scrollTop=scroller?.scrollTop??0,scrollLeft=scroller?.scrollLeft??0;
  const root=details.ownerDocument.documentElement,anchoring=root.hasAttribute('data-inbox-folding');
  root.setAttribute('data-inbox-folding','');
  details.style.removeProperty('height');details.removeAttribute('data-motion');details.removeAttribute('data-motion-closing');details.open=false;
  const height=details.offsetHeight;
  details.open=previous.open;if(previous.motion!==undefined)details.dataset.motion=previous.motion;details.toggleAttribute('data-motion-closing',previous.closing);
  if(previous.height)details.style.height=previous.height;
  if(scroller){scroller.scrollTop=scrollTop;scroller.scrollLeft=scrollLeft;}
  if(!anchoring)root.removeAttribute('data-inbox-folding');
  return height;
}

// Rounded radial outlines generated offline from the design's
// rounded radial outlines. The native host never spends startup CPU tracing
// nine shapes. 120 angular samples at icon size retain the source corners.
const SHAPES = Object.freeze([
  "polygon(99.20% 50.00%,98.08% 52.52%,96.76% 54.91%,95.84% 57.26%,95.33% 59.64%,95.18% 62.11%,95.47% 64.77%,95.84% 67.60%,95.75% 70.37%,95.19% 73.03%,94.18% 75.51%,92.80% 77.80%,91.02% 79.80%,88.91% 81.50%,86.48% 82.85%,83.85% 83.85%,81.53% 85.02%,79.53% 86.47%,77.78% 88.24%,76.23% 90.39%,74.74% 92.86%,72.91% 94.97%,70.81% 96.74%,68.44% 98.05%,65.91% 98.96%,63.24% 99.43%,60.50% 99.41%,57.75% 98.94%,55.04% 98.00%,52.48% 97.37%,50.00% 97.16%,47.52% 97.37%,44.96% 98.00%,42.25% 98.94%,39.50% 99.41%,36.76% 99.43%,34.09% 98.96%,31.56% 98.05%,29.19% 96.74%,27.09% 94.97%,25.26% 92.86%,23.77% 90.39%,22.22% 88.24%,20.47% 86.47%,18.47% 85.02%,16.15% 83.85%,13.52% 82.85%,11.09% 81.50%,8.98% 79.80%,7.20% 77.80%,5.82% 75.51%,4.81% 73.03%,4.25% 70.37%,4.16% 67.60%,4.53% 64.77%,4.82% 62.11%,4.67% 59.64%,4.16% 57.26%,3.24% 54.91%,1.92% 52.52%,0.80% 50.00%,0.19% 47.39%,0.01% 44.75%,0.25% 42.12%,0.98% 39.58%,2.09% 37.16%,3.65% 34.94%,5.62% 32.96%,7.66% 31.15%,9.26% 29.24%,10.49% 27.19%,11.41% 24.94%,12.01% 22.40%,12.62% 19.73%,13.62% 17.25%,15.00% 15.00%,16.74% 13.06%,18.75% 11.41%,21.02% 10.11%,23.52% 9.22%,26.17% 8.72%,28.94% 8.66%,31.50% 8.44%,33.82% 7.85%,36.01% 6.94%,38.11% 5.64%,40.21% 3.95%,42.47% 2.43%,44.89% 1.38%,47.42% 0.74%,50.00% 0.50%,52.58% 0.74%,55.11% 1.38%,57.53% 2.43%,59.79% 3.95%,61.89% 5.64%,63.99% 6.94%,66.18% 7.85%,68.50% 8.44%,71.06% 8.66%,73.83% 8.72%,76.48% 9.22%,78.98% 10.11%,81.25% 11.41%,83.26% 13.06%,85.00% 15.00%,86.38% 17.25%,87.38% 19.73%,87.99% 22.40%,88.59% 24.94%,89.51% 27.19%,90.74% 29.24%,92.34% 31.15%,94.38% 32.96%,96.35% 34.94%,97.91% 37.16%,99.02% 39.58%,99.75% 42.12%,99.99% 44.75%,99.81% 47.39%)",
  "polygon(96.31% 50.00%,97.63% 52.50%,98.78% 55.13%,99.53% 57.84%,99.90% 60.61%,99.91% 63.37%,99.56% 66.10%,98.86% 68.76%,97.83% 71.30%,96.48% 73.68%,94.83% 75.88%,92.85% 77.83%,90.62% 79.51%,88.15% 80.90%,85.49% 81.95%,82.75% 82.75%,81.91% 85.44%,80.87% 88.12%,79.47% 90.57%,77.78% 92.79%,75.84% 94.75%,73.66% 96.43%,71.29% 97.82%,68.76% 98.88%,66.12% 99.61%,63.40% 100.00%,60.62% 99.98%,57.85% 99.59%,55.13% 98.83%,52.50% 97.69%,50.00% 96.31%,47.50% 97.63%,44.87% 98.78%,42.16% 99.53%,39.39% 99.90%,36.63% 99.91%,33.90% 99.56%,31.24% 98.86%,28.70% 97.83%,26.32% 96.48%,24.12% 94.83%,22.17% 92.85%,20.49% 90.62%,19.10% 88.15%,18.05% 85.49%,17.25% 82.75%,14.56% 81.91%,11.88% 80.87%,9.43% 79.47%,7.21% 77.78%,5.25% 75.84%,3.57% 73.66%,2.18% 71.29%,1.12% 68.76%,0.39% 66.12%,0.00% 63.40%,0.02% 60.62%,0.41% 57.85%,1.17% 55.13%,2.31% 52.50%,3.69% 50.00%,2.37% 47.50%,1.22% 44.87%,0.47% 42.16%,0.10% 39.39%,0.09% 36.63%,0.44% 33.90%,1.14% 31.24%,2.17% 28.70%,3.52% 26.32%,5.17% 24.12%,7.15% 22.17%,9.38% 20.49%,11.85% 19.10%,14.51% 18.05%,17.25% 17.25%,18.09% 14.56%,19.13% 11.88%,20.53% 9.43%,22.22% 7.21%,24.16% 5.25%,26.34% 3.57%,28.71% 2.18%,31.24% 1.12%,33.88% 0.39%,36.60% 0.00%,39.38% 0.02%,42.15% 0.41%,44.87% 1.17%,47.50% 2.31%,50.00% 3.69%,52.50% 2.37%,55.13% 1.22%,57.84% 0.47%,60.61% 0.10%,63.37% 0.09%,66.10% 0.44%,68.76% 1.14%,71.30% 2.17%,73.68% 3.52%,75.88% 5.17%,77.83% 7.15%,79.51% 9.38%,80.90% 11.85%,81.95% 14.51%,82.75% 17.25%,85.44% 18.09%,88.12% 19.13%,90.57% 20.53%,92.79% 22.22%,94.75% 24.16%,96.43% 26.34%,97.82% 28.71%,98.88% 31.24%,99.61% 33.88%,100.00% 36.60%,99.98% 39.38%,99.59% 42.15%,98.83% 44.87%,97.69% 47.50%)",
  "polygon(95.18% 50.00%,95.30% 52.37%,95.66% 54.80%,96.17% 57.31%,96.57% 59.90%,96.71% 62.52%,96.52% 65.12%,96.08% 67.69%,95.39% 70.21%,94.46% 72.66%,93.30% 75.00%,91.85% 77.18%,90.19% 79.20%,88.35% 81.05%,86.33% 82.71%,84.17% 84.17%,81.83% 85.36%,79.39% 86.30%,76.96% 87.11%,74.70% 88.03%,72.59% 89.12%,70.59% 90.42%,68.67% 91.94%,66.75% 93.64%,64.71% 95.28%,62.52% 96.71%,60.17% 97.85%,57.72% 98.75%,55.19% 99.42%,52.61% 99.84%,50.00% 100.00%,47.39% 99.83%,44.81% 99.41%,42.28% 98.73%,39.84% 97.82%,37.49% 96.68%,35.30% 95.25%,33.26% 93.60%,31.34% 91.91%,29.41% 90.40%,27.41% 89.12%,25.29% 88.04%,23.02% 87.14%,20.58% 86.33%,18.14% 85.38%,15.81% 84.19%,13.65% 82.73%,11.64% 81.06%,9.80% 79.21%,8.15% 77.18%,6.70% 75.00%,5.54% 72.65%,4.62% 70.21%,3.94% 67.68%,3.50% 65.11%,3.32% 62.51%,3.46% 59.89%,3.87% 57.31%,4.38% 54.80%,4.72% 52.37%,4.82% 50.00%,4.70% 47.63%,4.34% 45.20%,3.83% 42.69%,3.43% 40.10%,3.29% 37.48%,3.48% 34.88%,3.92% 32.31%,4.61% 29.79%,5.54% 27.34%,6.70% 25.00%,8.15% 22.82%,9.81% 20.80%,11.65% 18.95%,13.67% 17.29%,15.83% 15.83%,18.17% 14.64%,20.61% 13.70%,23.04% 12.89%,25.30% 11.97%,27.41% 10.88%,29.41% 9.58%,31.33% 8.06%,33.25% 6.36%,35.29% 4.72%,37.48% 3.29%,39.83% 2.15%,42.28% 1.25%,44.81% 0.58%,47.39% 0.16%,50.00% 0.00%,52.61% 0.17%,55.19% 0.59%,57.72% 1.27%,60.16% 2.18%,62.51% 3.32%,64.70% 4.75%,66.74% 6.40%,68.66% 8.09%,70.59% 9.60%,72.59% 10.88%,74.71% 11.96%,76.98% 12.86%,79.42% 13.67%,81.86% 14.62%,84.19% 15.81%,86.35% 17.27%,88.36% 18.94%,90.20% 20.79%,91.85% 22.82%,93.30% 25.00%,94.46% 27.35%,95.38% 29.79%,96.06% 32.32%,96.50% 34.89%,96.68% 37.49%,96.54% 40.11%,96.13% 42.69%,95.62% 45.20%,95.28% 47.63%)",
  "polygon(100.00% 50.00%,99.55% 52.60%,98.15% 55.06%,96.23% 57.32%,94.42% 59.44%,92.72% 61.45%,91.09% 63.35%,89.65% 65.22%,88.80% 67.28%,88.50% 69.62%,88.30% 72.11%,88.09% 74.74%,87.87% 77.51%,87.63% 80.47%,86.88% 83.20%,85.36% 85.36%,83.20% 86.88%,80.47% 87.63%,77.51% 87.87%,74.74% 88.09%,72.11% 88.30%,69.62% 88.50%,67.28% 88.80%,65.22% 89.65%,63.35% 91.09%,61.45% 92.72%,59.44% 94.42%,57.32% 96.23%,55.06% 98.15%,52.60% 99.55%,50.00% 100.00%,47.40% 99.55%,44.94% 98.15%,42.68% 96.23%,40.56% 94.42%,38.55% 92.72%,36.65% 91.09%,34.78% 89.65%,32.72% 88.80%,30.38% 88.50%,27.89% 88.30%,25.26% 88.09%,22.49% 87.87%,19.53% 87.63%,16.80% 86.88%,14.64% 85.36%,13.12% 83.20%,12.37% 80.47%,12.13% 77.51%,11.91% 74.74%,11.70% 72.11%,11.50% 69.62%,11.20% 67.28%,10.35% 65.22%,8.91% 63.35%,7.28% 61.45%,5.58% 59.44%,3.77% 57.32%,1.85% 55.06%,0.45% 52.60%,0.00% 50.00%,0.45% 47.40%,1.85% 44.94%,3.77% 42.68%,5.58% 40.56%,7.28% 38.55%,8.91% 36.65%,10.35% 34.78%,11.20% 32.72%,11.50% 30.38%,11.70% 27.89%,11.91% 25.26%,12.13% 22.49%,12.37% 19.53%,13.12% 16.80%,14.64% 14.64%,16.80% 13.12%,19.53% 12.37%,22.49% 12.13%,25.26% 11.91%,27.89% 11.70%,30.38% 11.50%,32.72% 11.20%,34.78% 10.35%,36.65% 8.91%,38.55% 7.28%,40.56% 5.58%,42.68% 3.77%,44.94% 1.85%,47.40% 0.45%,50.00% 0.00%,52.60% 0.45%,55.06% 1.85%,57.32% 3.77%,59.44% 5.58%,61.45% 7.28%,63.35% 8.91%,65.22% 10.35%,67.28% 11.20%,69.62% 11.50%,72.11% 11.70%,74.74% 11.91%,77.51% 12.13%,80.47% 12.37%,83.20% 13.12%,85.36% 14.64%,86.88% 16.80%,87.63% 19.53%,87.87% 22.49%,88.09% 25.26%,88.30% 27.89%,88.50% 30.38%,88.80% 32.72%,89.65% 34.78%,91.09% 36.65%,92.72% 38.55%,94.42% 40.56%,96.23% 42.68%,98.15% 44.94%,99.55% 47.40%)",
  "polygon(100.00% 50.00%,99.64% 52.60%,98.54% 55.10%,96.61% 57.38%,94.94% 59.55%,94.01% 61.79%,93.70% 64.20%,94.06% 66.91%,94.59% 69.85%,94.29% 72.57%,93.30% 75.00%,91.69% 77.07%,89.49% 78.69%,86.67% 79.70%,84.14% 80.74%,82.22% 82.22%,80.74% 84.14%,79.70% 86.67%,78.69% 89.49%,77.07% 91.69%,75.00% 93.30%,72.57% 94.29%,69.85% 94.59%,66.91% 94.06%,64.20% 93.70%,61.79% 94.01%,59.55% 94.94%,57.38% 96.61%,55.10% 98.54%,52.60% 99.64%,50.00% 100.00%,47.40% 99.64%,44.90% 98.54%,42.62% 96.61%,40.45% 94.94%,38.21% 94.01%,35.80% 93.70%,33.09% 94.06%,30.15% 94.59%,27.43% 94.29%,25.00% 93.30%,22.93% 91.69%,21.31% 89.49%,20.30% 86.67%,19.26% 84.14%,17.78% 82.22%,15.86% 80.74%,13.33% 79.70%,10.51% 78.69%,8.31% 77.07%,6.70% 75.00%,5.71% 72.57%,5.41% 69.85%,5.94% 66.91%,6.30% 64.20%,5.99% 61.79%,5.06% 59.55%,3.39% 57.38%,1.46% 55.10%,0.36% 52.60%,0.00% 50.00%,0.36% 47.40%,1.46% 44.90%,3.39% 42.62%,5.06% 40.45%,5.99% 38.21%,6.30% 35.80%,5.94% 33.09%,5.41% 30.15%,5.71% 27.43%,6.70% 25.00%,8.31% 22.93%,10.51% 21.31%,13.33% 20.30%,15.86% 19.26%,17.78% 17.78%,19.26% 15.86%,20.30% 13.33%,21.31% 10.51%,22.93% 8.31%,25.00% 6.70%,27.43% 5.71%,30.15% 5.41%,33.09% 5.94%,35.80% 6.30%,38.21% 5.99%,40.45% 5.06%,42.62% 3.39%,44.90% 1.46%,47.40% 0.36%,50.00% 0.00%,52.60% 0.36%,55.10% 1.46%,57.38% 3.39%,59.55% 5.06%,61.79% 5.99%,64.20% 6.30%,66.91% 5.94%,69.85% 5.41%,72.57% 5.71%,75.00% 6.70%,77.07% 8.31%,78.69% 10.51%,79.70% 13.33%,80.74% 15.86%,82.22% 17.78%,84.14% 19.26%,86.67% 20.30%,89.49% 21.31%,91.69% 22.93%,93.30% 25.00%,94.29% 27.43%,94.59% 30.15%,94.06% 33.09%,93.70% 35.80%,94.01% 38.21%,94.94% 40.45%,96.61% 42.62%,98.54% 44.90%,99.64% 47.40%)",
  "polygon(92.62% 50.00%,94.33% 52.32%,95.98% 54.83%,97.36% 57.50%,98.43% 60.29%,99.23% 63.19%,99.76% 66.17%,100.00% 69.19%,99.94% 72.23%,99.56% 75.25%,98.84% 78.20%,97.85% 81.07%,96.57% 83.84%,95.03% 86.47%,93.24% 88.94%,91.22% 91.22%,88.94% 93.24%,86.47% 95.03%,83.84% 96.57%,81.07% 97.85%,78.20% 98.84%,75.25% 99.56%,72.23% 99.94%,69.19% 100.00%,66.17% 99.76%,63.19% 99.23%,60.29% 98.43%,57.50% 97.36%,54.83% 95.98%,52.32% 94.33%,50.00% 92.62%,47.68% 94.33%,45.17% 95.98%,42.50% 97.36%,39.71% 98.43%,36.81% 99.23%,33.83% 99.76%,30.81% 100.00%,27.77% 99.94%,24.75% 99.56%,21.80% 98.84%,18.93% 97.85%,16.16% 96.57%,13.53% 95.03%,11.06% 93.24%,8.78% 91.22%,6.76% 88.94%,4.97% 86.47%,3.43% 83.84%,2.15% 81.07%,1.16% 78.20%,0.44% 75.25%,0.06% 72.23%,0.00% 69.19%,0.24% 66.17%,0.77% 63.19%,1.57% 60.29%,2.64% 57.50%,4.02% 54.83%,5.67% 52.32%,7.38% 50.00%,5.67% 47.68%,4.02% 45.17%,2.64% 42.50%,1.57% 39.71%,0.77% 36.81%,0.24% 33.83%,0.00% 30.81%,0.06% 27.77%,0.44% 24.75%,1.16% 21.80%,2.15% 18.93%,3.43% 16.16%,4.97% 13.53%,6.76% 11.06%,8.78% 8.78%,11.06% 6.76%,13.53% 4.97%,16.16% 3.43%,18.93% 2.15%,21.80% 1.16%,24.75% 0.44%,27.77% 0.06%,30.81% 0.00%,33.83% 0.24%,36.81% 0.77%,39.71% 1.57%,42.50% 2.64%,45.17% 4.02%,47.68% 5.67%,50.00% 7.38%,52.32% 5.67%,54.83% 4.02%,57.50% 2.64%,60.29% 1.57%,63.19% 0.77%,66.17% 0.24%,69.19% 0.00%,72.23% 0.06%,75.25% 0.44%,78.20% 1.16%,81.07% 2.15%,83.84% 3.43%,86.47% 4.97%,88.94% 6.76%,91.22% 8.78%,93.24% 11.06%,95.03% 13.53%,96.57% 16.16%,97.85% 18.93%,98.84% 21.80%,99.56% 24.75%,99.94% 27.77%,100.00% 30.81%,99.76% 33.83%,99.23% 36.81%,98.43% 39.71%,97.36% 42.50%,95.98% 45.17%,94.33% 47.68%)",
  "polygon(98.21% 50.00%,99.16% 52.58%,99.76% 55.23%,99.99% 57.92%,99.87% 60.60%,99.39% 63.23%,98.57% 65.78%,97.41% 68.20%,95.94% 70.45%,94.17% 72.50%,92.11% 74.31%,89.88% 75.90%,87.85% 77.50%,86.13% 79.26%,84.64% 81.19%,83.36% 83.36%,82.29% 85.86%,81.14% 88.46%,79.67% 90.83%,77.90% 92.96%,75.88% 94.82%,73.63% 96.38%,71.20% 97.62%,68.62% 98.52%,65.94% 99.06%,63.19% 99.24%,60.42% 99.04%,57.67% 98.45%,55.01% 97.68%,52.47% 97.20%,50.00% 97.04%,47.53% 97.20%,44.99% 97.68%,42.33% 98.45%,39.58% 99.04%,36.81% 99.24%,34.06% 99.06%,31.38% 98.52%,28.80% 97.62%,26.37% 96.38%,24.12% 94.82%,22.10% 92.96%,20.33% 90.83%,18.86% 88.46%,17.71% 85.86%,16.64% 83.36%,15.36% 81.19%,13.87% 79.26%,12.15% 77.50%,10.12% 75.90%,7.89% 74.31%,5.83% 72.50%,4.06% 70.45%,2.59% 68.20%,1.43% 65.78%,0.61% 63.23%,0.13% 60.60%,0.01% 57.92%,0.24% 55.23%,0.84% 52.58%,1.79% 50.00%,3.11% 47.54%,4.35% 45.20%,5.22% 42.91%,5.79% 40.60%,6.09% 38.23%,6.10% 35.74%,5.94% 33.09%,6.04% 30.43%,6.47% 27.82%,7.24% 25.31%,8.33% 22.94%,9.70% 20.72%,11.36% 18.71%,13.26% 16.92%,15.38% 15.38%,17.71% 14.13%,20.19% 13.19%,22.81% 12.58%,25.41% 12.14%,27.78% 11.52%,29.96% 10.66%,32.00% 9.57%,33.96% 8.22%,35.87% 6.53%,37.89% 4.80%,40.09% 3.36%,42.43% 2.23%,44.89% 1.41%,47.43% 0.92%,50.00% 0.75%,52.57% 0.92%,55.11% 1.41%,57.57% 2.23%,59.91% 3.36%,62.11% 4.80%,64.13% 6.53%,66.04% 8.22%,68.00% 9.57%,70.04% 10.66%,72.22% 11.52%,74.59% 12.14%,77.19% 12.58%,79.81% 13.19%,82.29% 14.13%,84.62% 15.38%,86.74% 16.92%,88.64% 18.71%,90.30% 20.72%,91.67% 22.94%,92.76% 25.31%,93.53% 27.82%,93.96% 30.43%,94.06% 33.09%,93.90% 35.74%,93.91% 38.23%,94.21% 40.60%,94.78% 42.91%,95.65% 45.20%,96.89% 47.54%)",
  "polygon(89.38% 50.00%,89.83% 52.09%,91.45% 54.36%,93.62% 56.91%,96.07% 59.79%,97.72% 62.79%,97.55% 65.45%,96.09% 67.69%,92.95% 69.12%,89.29% 70.02%,86.06% 70.82%,83.43% 71.71%,81.86% 73.15%,80.99% 75.10%,80.97% 77.89%,81.23% 81.23%,81.52% 85.00%,81.09% 88.40%,79.39% 90.45%,76.89% 91.40%,73.50% 90.71%,70.02% 89.29%,66.94% 88.04%,64.29% 87.22%,62.17% 87.45%,60.32% 88.52%,58.67% 90.77%,56.91% 93.62%,54.92% 96.84%,52.59% 99.34%,50.00% 100.00%,47.42% 99.30%,45.09% 96.75%,43.10% 93.56%,41.34% 90.73%,39.68% 88.51%,37.83% 87.45%,35.71% 87.23%,33.05% 88.07%,29.95% 89.35%,26.45% 90.79%,23.09% 91.44%,20.61% 90.45%,18.93% 88.36%,18.54% 84.93%,18.82% 81.18%,19.06% 77.86%,19.02% 75.09%,18.14% 73.15%,16.55% 71.72%,13.91% 70.84%,10.65% 70.05%,6.97% 69.16%,3.87% 67.71%,2.45% 65.45%,2.32% 62.78%,4.02% 59.77%,6.44% 56.90%,8.59% 54.35%,10.19% 52.09%,10.62% 50.00%,10.17% 47.91%,8.55% 45.64%,6.38% 43.09%,3.93% 40.21%,2.28% 37.21%,2.45% 34.55%,3.91% 32.31%,7.05% 30.88%,10.71% 29.98%,13.94% 29.18%,16.57% 28.29%,18.14% 26.85%,19.01% 24.90%,19.03% 22.11%,18.77% 18.77%,18.48% 15.00%,18.91% 11.60%,20.61% 9.55%,23.11% 8.60%,26.50% 9.29%,29.98% 10.71%,33.06% 11.96%,35.71% 12.78%,37.83% 12.55%,39.68% 11.48%,41.33% 9.23%,43.09% 6.38%,45.08% 3.16%,47.41% 0.66%,50.00% 0.00%,52.58% 0.70%,54.91% 3.25%,56.90% 6.44%,58.66% 9.27%,60.32% 11.49%,62.17% 12.55%,64.29% 12.77%,66.95% 11.93%,70.05% 10.65%,73.55% 9.21%,76.91% 8.56%,79.39% 9.55%,81.07% 11.64%,81.46% 15.07%,81.18% 18.82%,80.94% 22.14%,80.98% 24.91%,81.86% 26.85%,83.45% 28.28%,86.09% 29.16%,89.35% 29.95%,93.03% 30.84%,96.13% 32.29%,97.55% 34.55%,97.68% 37.22%,95.98% 40.23%,93.56% 43.10%,91.41% 45.65%,89.81% 47.91%)",
  "polygon(100.00% 50.00%,99.45% 52.59%,97.58% 55.00%,95.20% 57.16%,92.34% 59.00%,88.94% 60.43%,85.58% 61.56%,82.66% 62.54%,82.03% 64.26%,83.42% 67.03%,85.01% 70.21%,86.38% 73.63%,87.09% 76.95%,87.24% 80.16%,86.83% 83.16%,85.36% 85.36%,83.14% 86.80%,80.11% 87.18%,76.90% 87.02%,73.57% 86.30%,70.15% 84.91%,66.98% 83.33%,64.23% 81.96%,62.57% 82.74%,61.59% 85.67%,60.46% 89.05%,59.02% 92.43%,57.17% 95.28%,55.01% 97.66%,52.59% 99.50%,50.00% 100.00%,47.41% 99.45%,45.00% 97.58%,42.84% 95.20%,41.00% 92.34%,39.57% 88.94%,38.44% 85.58%,37.46% 82.66%,35.74% 82.03%,32.97% 83.42%,29.79% 85.01%,26.37% 86.38%,23.05% 87.09%,19.84% 87.24%,16.84% 86.83%,14.64% 85.36%,13.20% 83.14%,12.82% 80.11%,12.98% 76.90%,13.70% 73.57%,15.09% 70.15%,16.67% 66.98%,18.04% 64.23%,17.26% 62.57%,14.33% 61.59%,10.95% 60.46%,7.57% 59.02%,4.72% 57.17%,2.34% 55.01%,0.50% 52.59%,0.00% 50.00%,0.55% 47.41%,2.42% 45.00%,4.80% 42.84%,7.66% 41.00%,11.06% 39.57%,14.42% 38.44%,17.34% 37.46%,17.97% 35.74%,16.58% 32.97%,14.99% 29.79%,13.62% 26.37%,12.91% 23.05%,12.76% 19.84%,13.17% 16.84%,14.64% 14.64%,16.86% 13.20%,19.89% 12.82%,23.10% 12.98%,26.43% 13.70%,29.85% 15.09%,33.02% 16.67%,35.77% 18.04%,37.43% 17.26%,38.41% 14.33%,39.54% 10.95%,40.98% 7.57%,42.83% 4.72%,44.99% 2.34%,47.41% 0.50%,50.00% 0.00%,52.59% 0.55%,55.00% 2.42%,57.16% 4.80%,59.00% 7.66%,60.43% 11.06%,61.56% 14.42%,62.54% 17.34%,64.26% 17.97%,67.03% 16.58%,70.21% 14.99%,73.63% 13.62%,76.95% 12.91%,80.16% 12.76%,83.16% 13.17%,85.36% 14.64%,86.80% 16.86%,87.18% 19.89%,87.02% 23.10%,86.30% 26.43%,84.91% 29.85%,83.33% 33.02%,81.96% 35.77%,82.74% 37.43%,85.67% 38.41%,89.05% 39.54%,92.43% 40.98%,95.28% 42.83%,97.66% 44.99%,99.50% 47.41%)"
]);
function shapeFor(id){
  let hash=2166136261;
  for(const char of id)hash=Math.imul(hash^char.codePointAt(0),16777619);
  return SHAPES[(hash>>>0)%SHAPES.length];
}

export function mountMotion(doc = document) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const active = new Map(), visual = new Map(), presses = new Map();
  let tick = 0, previous = 0, routeAnimation, preserved = null, preservedAnchors=[];
  let tabIntent=false,tabIntentFrame=0,focusRevealFrame=0;
  const root = doc.documentElement;
  const stopTick = () => { if(tick)cancelAnimationFrame(tick); tick=0;previous=0; };
  const updateFolding = () => root.toggleAttribute('data-inbox-folding',active.size>0);
  function clearPresentation(details) {
    details.removeAttribute('data-motion');
    details.removeAttribute('data-motion-closing');
    details.removeAttribute('data-motion-sticky-anchor');
    details.style.removeProperty('height');
    directSummary(details)?.removeAttribute('aria-expanded');
    for(const el of directBody(details))el.inert=false;
  }
  function applyState(state) {
    const {details, opening, position}=state;
    // Freeze first; setting open must not allow a frame at natural height.
    details.style.height=Math.max(0,position)+'px';
    details.dataset.motion=opening?'opening':'closing';
    details.toggleAttribute('data-motion-closing',!opening);
    details.toggleAttribute('data-motion-sticky-anchor',!opening&&!!state.stickyAnchor);
    details.open=true;
    directSummary(details)?.setAttribute('aria-expanded',String(opening));
    for(const el of directBody(details))el.inert=!opening;
  }
  function cancelVisual(rootNode = null) {
    for(const [el, list] of visual)if(!rootNode||rootNode===el||rootNode.contains(el)){
      for(const animation of list)animation.cancel();visual.delete(el);
    }
  }
  // A sticky shelf header can be visually pinned hundreds of pixels below
  // its natural location. Closing shrinks its containing block, so without
  // compensation the very control just used jumps above the scrollport.
  // Anchor only that genuinely pinned interaction, and release it as soon
  // as the reader intentionally scrolls. Ordinary inline folds are untouched.
  const reducedSticky=new Map();
  function captureSticky(details,summary){
    if(!details.matches('.shelf')||getComputedStyle(summary).position!=='sticky')return null;
    const pane=details.closest('.pane-scroll');if(!pane)return null;
    const box=summary.getBoundingClientRect(),natural=details.getBoundingClientRect(),viewport=pane.getBoundingClientRect();
    if(box.top-natural.top<4||box.bottom<=viewport.top||box.top>=viewport.bottom)return null;
    return {pane,offset:box.top-viewport.top};
  }
  function adjustSticky(details,anchor){
    if(!anchor||!details.isConnected||!anchor.pane.contains(details)||!anchor.pane.clientHeight)return;
    const summary=directSummary(details),box=summary?.getBoundingClientRect(),viewport=anchor.pane.getBoundingClientRect();
    if(!box?.height)return;const delta=box.top-viewport.top-anchor.offset;
    if(delta<-.6)anchor.pane.scrollTop=Math.max(0,anchor.pane.scrollTop+delta);
  }
  function releaseSticky(event){
    const pane=event.target?.closest?.('.pane-scroll');if(!pane)return;
    for(const state of active.values())if(state.stickyAnchor?.pane===pane){state.stickyAnchor=null;state.details.removeAttribute('data-motion-sticky-anchor')}
    for(const [details,anchor] of reducedSticky)if(anchor.pane===pane)reducedSticky.delete(details);
  }
  function releaseStickyKey(event){if(['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(event.key)&&!event.target?.closest?.('input,textarea,select'))releaseSticky(event)}
  function finish(state) {
    // Hidden descendants cannot be measured after native closure. Commit
    // their logical targets immediately before, with no intermediate paint.
    if(!state.opening)for(const child of [...active.values()])if(child!==state&&active.has(child.details)&&state.details.contains(child.details))finish(child);
    active.delete(state.details);
    state.details.open=state.opening;
    clearPresentation(state.details);
    if(!state.opening)adjustSticky(state.details,state.stickyAnchor);
  }
  function settleAll() {
    stopTick();preserved=null;preservedAnchors=[];
    const states=[...active.values()].sort((a,b)=>a.details.contains(b.details)?1:b.details.contains(a.details)?-1:0);
    for(const state of states)finish(state);
    updateFolding();cancelVisual();routeAnimation?.cancel();routeAnimation=undefined;
    for(const press of presses.values()){clearTimeout(press.timer);press.el.removeAttribute('data-motion-press');}presses.clear();
  }
  function queue() {
    updateFolding();
    if(!tick&&active.size){previous=performance.now();tick=requestAnimationFrame(frame);}
  }
  function frame(now) {
    tick=0;
    const dt=Math.max(.001,Math.min(.025,(now-previous)/1000));previous=now;
    // Measure all first. No per-disclosure synchronous read-after-write and
    // no transformed rectangles as targets. If an inner fold is moving, its
    // parent's next frame sees its real layout, not a projected visual box.
    const reads=[];
    // Correct any sticky movement resulting from the previous height write
    // before calculating this frame's other geometry.
    for(const state of active.values())if(!state.opening&&state.stickyAnchor)adjustSticky(state.details,state.stickyAnchor);
    // A real resize or reading-mode change can change the closed header.
    // Re-read just that state once, before the batch of layout target reads.
    for(const state of active.values()){if(state.opening||!state.details.isConnected)continue;const width=state.details.offsetWidth,header=directSummary(state.details)?.offsetHeight??0;if(width!==state.layoutWidth||header!==state.summaryHeight){state.layoutWidth=width;state.summaryHeight=header;state.closedHeight=measureClosed(state.details);}}
    for(const state of active.values()){
      if(!state.details.isConnected){active.delete(state.details);clearPresentation(state.details);continue;}
      let stickyBase=null;const anchor=state.stickyAnchor;
      if(!state.opening&&anchor){const natural=state.details.getBoundingClientRect(),viewport=anchor.pane.getBoundingClientRect();stickyBase={pane:anchor.pane,base:natural.top-viewport.top-anchor.offset,scroll:anchor.pane.scrollTop};}
      reads.push([state,state.opening?measure(state.details,false):state.closedHeight,stickyBase]);
    }
    const completed=[];
    for(const [state,target,stickyBase] of reads){
      [state.position,state.velocity]=bounded(state.position,state.velocity,target,dt);
      if(Math.abs(state.position-target)<.6&&Math.abs(state.velocity)<8){
        // Do not release an opening ancestor to auto-height while a direct
        // descendant fold is still adjusting it, except when closing.
        const movingChild=state.opening&&reads.some(([child])=>child!==state&&state.details.contains(child.details));
        if(!movingChild){completed.push(state);continue;}
      }
      // Predict where the sticky containing block ends at this spring
      // height, then move the pane in the same frame rather than displaying
      // one frame of header overshoot. No extra layout read after writes.
      if(stickyBase){const delta=stickyBase.base+Math.max(0,state.position-state.closedHeight);if(delta<-.6)stickyBase.pane.scrollTop=Math.max(0,stickyBase.scroll+delta)}
      state.details.style.height=Math.max(0,state.position)+'px';
    }
    // Complete inner folds before their ancestor. The last <1px is layout
    // rounding, not a delayed jump to an arbitrary max-height.
    completed.sort((a,b)=>a.details.contains(b.details)?1:b.details.contains(a.details)?-1:0);
    for(const state of completed)if(active.has(state.details))finish(state);
    updateFolding();
    if(active.size)tick=requestAnimationFrame(frame);
  }
  function track(el,animation){
    if(!animation)return;
    if(!visual.has(el))visual.set(el,new Set());visual.get(el).add(animation);
    animation.finished.catch(()=>{}).then(()=>{const list=visual.get(el);list?.delete(animation);if(!list?.size)visual.delete(el);});
  }
  // Only short opacity arrivals on newly revealed logical siblings. A single
  // ancestor fade does not repeat for every paragraph, or multiply the
  // opacity of all nested rows. Nothing physically slides inside the fold.
  function reveal(details){
    const rows=[...details.querySelectorAll('details[data-disclosure-key],.related-thread,.task-item')].filter(el=>el.parentElement?.closest('details[data-disclosure-key]')===details);
    const targets=rows.length?rows.slice(0,4):directBody(details);
    targets.forEach((el,i)=>{if(!el.animate)return;track(el,el.animate([{opacity:.32},{opacity:1}],{duration:160,delay:i*20,easing:'cubic-bezier(.22,1,.36,1)',fill:'backwards'}));});
  }
  function toggle(details,summary){
    const old=active.get(details),opening=old?!old.opening:!details.open;
    if(reduced.matches||!details.isConnected){if(old){old.opening=opening;finish(old);}else details.open=opening;updateFolding();return;}
    const position=old?.position??details.offsetHeight;
    if(!opening&&directBody(details).some(el=>el.contains(doc.activeElement)))summary.focus({preventScroll:true});
    if(!opening){
      cancelVisual(details);
      // A child retains its current fold while the ancestor closes. Its own
      // target is committed only at the end of the ancestor's fold, not now:
      // committing it here would change the parent's painted body abruptly.
    }
    const state={details,opening,position,velocity:old?.velocity??0,closedHeight:opening?null:measureClosed(details),layoutWidth:details.offsetWidth,summaryHeight:summary.offsetHeight,interactedAt:performance.now(),stickyAnchor:opening?null:captureSticky(details,summary)};
    active.set(details,state);applyState(state);
    if(opening&&!old)reveal(details);
    queue();
  }
  // The browser may centre a link taller than the viewport and hide its
  // identity under the sticky state heading. Only an actual keyboard Tab
  // may request this one-frame correction; refresh and Back preserve their
  // own chosen anchors. Pointer scrolling is never repositioned.
  function noteTab(event){
    if(event.key!=='Tab'||!event.isTrusted)return;
    tabIntent=true;cancelAnimationFrame(tabIntentFrame);
    tabIntentFrame=requestAnimationFrame(()=>{tabIntent=false;tabIntentFrame=0});
  }
  function revealTabbedTitle(el){
    if(!el?.matches?.('a.mobile-focus-link,summary.work-summary'))return;
    const shelf=el.closest('.shelf'),pane=el.closest('.list-pane'),head=shelf&&directSummary(shelf);
    if(!pane||!head||getComputedStyle(head).position!=='sticky')return;
    cancelAnimationFrame(focusRevealFrame);
    focusRevealFrame=requestAnimationFrame(()=>{
      focusRevealFrame=0;
      if(doc.activeElement!==el||!el.isConnected||!pane.contains(el))return;
      const title=el.querySelector('.work-title-line>strong');if(!title)return;
      const h=head.getBoundingClientRect(),v=pane.getBoundingClientRect(),t=title.getBoundingClientRect();
      if(h.bottom<=v.top||h.top>=v.bottom)return;
      const overlap=h.bottom-t.top;
      if(overlap>0)pane.scrollTop-=overlap+4;
    });
  }
  function ensureFocused(event){
    const fromTab=tabIntent;tabIntent=false;
    if(preserved!==null)return; // a keyed refresh is between capture and restore
    // Native details exposes the content to keyboard navigation immediately.
    // If a fast Tab reaches a child that is still clipped, settle just its
    // opening ancestors; never leave an invisible focus target.
    const el=event.target;if(!el?.getBoundingClientRect)return;
    const box=el.getBoundingClientRect();
    const reveal=[...active.values()].filter(s=>s.opening&&s.details.contains(el)&&el!==directSummary(s.details)&&box.bottom>s.details.getBoundingClientRect().bottom+1);
    reveal.sort((a,b)=>a.details.contains(b.details)?1:b.details.contains(a.details)?-1:0);
    for(const state of reveal)finish(state);
    if(reveal.length){updateFolding();el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});}
    if(fromTab)revealTabbedTitle(el);
  }
  function click(event){
    if(event.defaultPrevented||event.button>0)return;
    const summary=event.target.closest?.('summary'),details=summary?.parentElement;
    if(!details?.matches('details[data-disclosure-key]')||summary!==directSummary(details))return;
    if(event.target.closest?.('a,button,input,textarea,select,[contenteditable=true]'))return;
    // Inspector routing runs in the presentation's capture handler, which
    // prevents the default event only when its responsive pane is active.
    if(reduced.matches){
      const anchor=details.open?captureSticky(details,summary):null;
      if(anchor){reducedSticky.set(details,anchor);requestAnimationFrame(()=>{const current=reducedSticky.get(details);reducedSticky.delete(details);if(current&&!details.open)adjustSticky(details,current)})}
      return;
    }
    event.preventDefault();toggle(details,summary);
  }
  const pressable='details[data-disclosure-key] > summary,.task-item,.back-link,.entry-open,.iconbtn,.route-link,.filter-trigger,.state-choice,.text-action,.dv-capacity-link,.dv-related,.inspector-back,[data-motion-pressable]';
  function down(event){
    if(event.button>0)return;
    const el=event.target.closest?.(pressable);if(!el)return;
    const old=presses.get(event.pointerId);if(old){clearTimeout(old.timer);old.el.removeAttribute('data-motion-press');}
    el.setAttribute('data-motion-press','');presses.set(event.pointerId,{el,at:performance.now(),timer:0});
  }
  function release(event){
    const press=presses.get(event.pointerId);if(!press)return;
    clearTimeout(press.timer);press.timer=setTimeout(()=>{if(presses.get(event.pointerId)!==press)return;press.el.removeAttribute('data-motion-press');presses.delete(event.pointerId);},Math.max(0,100-(performance.now()-press.at)));
  }
  doc.addEventListener('click',click);doc.addEventListener('focusin',ensureFocused);doc.addEventListener('wheel',releaseSticky,{passive:true});doc.addEventListener('touchmove',releaseSticky,{passive:true});doc.addEventListener('pointerdown',releaseSticky,{passive:true});doc.addEventListener('keydown',releaseStickyKey);doc.addEventListener('keydown',noteTab,true);
  doc.addEventListener('pointerdown',down,{passive:true});doc.addEventListener('pointerup',release,{passive:true});doc.addEventListener('pointercancel',release,{passive:true});
  reduced.addEventListener?.('change',settleAll);
  function takeAnchors(){
    const anchors=new Map();
    for(const state of active.values()){
      const summary=directSummary(state.details);if(!summary?.isConnected)continue;
      const pane=state.details.closest('.pane-scroll'),rect=pane?.getBoundingClientRect()??{top:0,bottom:innerHeight};
      const box=summary.getBoundingClientRect();if(!box.height||box.bottom<=rect.top+2||box.top>=rect.bottom-2)continue;
      const scroller=pane||doc.scrollingElement,entry=anchors.get(scroller);
      if(!entry||state.interactedAt>=entry.interactedAt)anchors.set(scroller,{pane,scroller,key:state.details.dataset.disclosureKey,offset:box.top-rect.top,interactedAt:state.interactedAt});
    }
    return [...anchors.values()];
  }
  function restoreAnchors(nodes){
    // Generic pane restoration has already run. An active fold's actual
    // summary is the more useful anchor while the user is manipulating it.
    const shifts=[];
    for(const anchor of preservedAnchors){
      const details=nodes.get(anchor.key),summary=details&&directSummary(details);
      if(!summary||!active.has(details)||details.closest('.pane-scroll')!==anchor.pane)continue;
      const box=summary.getBoundingClientRect(),rect=anchor.pane?.getBoundingClientRect()??{top:0};
      if(box.height)shifts.push([anchor.scroller,anchor.scroller.scrollTop+box.top-rect.top-anchor.offset]);
    }
    for(const [scroller,top] of shifts)scroller.scrollTop=top;
    preservedAnchors=[];
  }
  function marks(){for(const mark of doc.querySelectorAll('.work-mark[data-project-shape-key]')){const key=mark.dataset.projectShapeKey;if(key&&!mark.style.getPropertyValue('--project-outline'))mark.style.setProperty('--project-outline',shapeFor(key));}}
  return {
    // A data refresh can preserve an in-flight fold by stable disclosure key.
    // Capture logical opens via toggleState; restore scroll/focus in the
    // presentation, then call afterRender once replacement markup is ready.
    toggleField(details,button){toggle(details,button)},
    toggleState(details){return active.get(details)?.opening??details.open;},
    beforeRender({preserve=false}={}){
      if(!preserve){settleAll();return;}
      stopTick();preservedAnchors=takeAnchors();
      preserved=[...active.values()].map(s=>({key:s.details.dataset.disclosureKey,old:s.details,opening:s.opening,position:s.position,velocity:s.velocity,closedHeight:s.closedHeight,layoutWidth:s.layoutWidth,summaryHeight:s.summaryHeight,interactedAt:s.interactedAt,stickyAnchor:s.stickyAnchor}));
      cancelVisual();routeAnimation?.cancel();routeAnimation=undefined;
    },
    afterRender(){
      if(preserved){
        active.clear();
        const nodes=new Map([...doc.querySelectorAll('details[data-disclosure-key]')].map(el=>[el.dataset.disclosureKey,el]));
        const entries=preserved.map(entry=>[entry,nodes.get(entry.key)]);
        // Rehydrate ancestors before children: a closing ancestor has a
        // logical false state but is physically open until its fold settles.
        entries.sort((a,b)=>a[1]&&b[1]?(a[1].contains(b[1])?-1:b[1].contains(a[1])?1:0):0);
        for(const [entry,details] of entries){
          // Responsive transition into the desktop inspector hands ownership
          // of primary row selection back to the presentation. Do not revive
          // a mobile inline fold over its now hidden duplicate detail.
          if(details?.hasAttribute('data-inspector-desktop')&&details.closest('.workspace[data-layout=wide]')){clearPresentation(details);continue;}
          if(!details||reduced.matches||details.parentElement?.closest('details:not([open])')){
            if(entry.old.isConnected){entry.old.open=entry.opening;clearPresentation(entry.old);}
            continue;
          }
          const state={...entry,details};if(!state.opening)state.closedHeight=measureClosed(details);
          state.layoutWidth=details.offsetWidth;state.summaryHeight=directSummary(details).offsetHeight;
          active.set(details,state);applyState(state);
        }
        restoreAnchors(nodes);preserved=null;queue();
        if(doc.activeElement)ensureFocused({target:doc.activeElement});
      }
      marks();
    },
    route(main,direction=0){
      routeAnimation?.cancel();
      if(!direction||reduced.matches||!main?.animate)return;
      // A route/inspector changes focus; no fake sideways desktop stack.
      // A short fade on the incoming content, never movement or width change.
      routeAnimation=main.animate([{opacity:.78},{opacity:1}],{duration:160,easing:'cubic-bezier(.22,1,.36,1)'});
    },
    teardown(){settleAll();doc.removeEventListener('click',click);doc.removeEventListener('focusin',ensureFocused);doc.removeEventListener('wheel',releaseSticky);doc.removeEventListener('touchmove',releaseSticky);doc.removeEventListener('pointerdown',releaseSticky);doc.removeEventListener('keydown',releaseStickyKey);doc.removeEventListener('keydown',noteTab,true);cancelAnimationFrame(tabIntentFrame);cancelAnimationFrame(focusRevealFrame);reducedSticky.clear();doc.removeEventListener('pointerdown',down);doc.removeEventListener('pointerup',release);doc.removeEventListener('pointercancel',release);reduced.removeEventListener?.('change',settleAll);},
  };
}

export {advance,springFrames,MOVE,MOVE_FAST,REST,FADE,FADE_FAST};
