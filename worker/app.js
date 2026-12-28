import PACKAGE from "../package.json";
import { App, applyDocumentTheme, applyHostStyleVariables, applyHostFonts } from "@modelcontextprotocol/ext-apps";
import { OpenAIExtensions } from "@openai/mcp-extensions/app";
import { mountDashboard } from './presentation.js';

// MCP Apps host context updates are partial. Keep the last supplied values, and
// let the host, not a viewport-width guess, identify its platform and theme.
// The OpenAI extension exposes composer occlusion in viewport CSS pixels.
function mountHostContext(app, extensions, dashboard) {
  const root=document.documentElement;
  const hostVariables=new Set();
  const systemTheme=window.matchMedia('(prefers-color-scheme: dark)');
  // This app advertises only fullscreen. displayMode is an optional host
  // field; use our declared mode until the host supplies an actual override.
  // Never infer platform or mode from the viewport, and never manufacture a
  // host-reported data-display-mode attribute when context omitted it.
  let platform, displayMode='fullscreen', hostTheme, lastTheme, lastFonts, resizeFrame=0;
  let disposed=false;
  const setPx=(name,value)=>root.style.setProperty(name,`${Math.max(0,Math.ceil(value))}px`);
  let floating=[],focusFrame=0;
  function revealFocus(){
    cancelAnimationFrame(focusFrame);focusFrame=requestAnimationFrame(()=>{
      if(disposed)return;const el=document.activeElement,pane=el?.closest('.pane-scroll');
      if(!pane||!el.matches(':focus-visible')||pane.hidden||el===pane)return;
      const r=el.getBoundingClientRect(),v=pane.getBoundingClientRect(),cs=getComputedStyle(pane);
      if(!r.height||r.height>v.height/2)return;
      const top=v.top+(parseFloat(cs.scrollPaddingTop)||0),bottom=v.bottom-(parseFloat(cs.scrollPaddingBottom)||0);
      if(r.top<top)pane.scrollTop+=r.top-top;else if(r.bottom>bottom)pane.scrollTop+=r.bottom-bottom;
      for(const block of floating){const a=el.getBoundingClientRect();if(a.right<=block.x||a.left>=block.right||a.bottom<=block.y||a.top>=block.bottom)continue;
        const up=a.bottom-block.y+8,down=a.top-block.bottom-8,possible=[up,down].filter(d=>pane.scrollTop+d>=0&&pane.scrollTop+d<=pane.scrollHeight-pane.clientHeight&&a.top-d>=top&&a.bottom-d<=bottom);
        if(possible.length)pane.scrollTop+=possible.sort((x,y)=>Math.abs(x)-Math.abs(y))[0];
      }
    });
  }
  function updateOcclusion(){
    const width=innerWidth,height=innerHeight,rects=extensions.occludingRects,raw=app.getHostContext?.()?.['openai/occludingRects'];
    const valid=Array.isArray(rects)&&rects.every(r=>r&&[r.x,r.y,r.width,r.height].every(Number.isFinite)&&r.width>0&&r.height>0);
    let top=0,bottom=0,left=0,right=0;floating=[];
    root.dataset.hostRects=raw===undefined?'not-supplied':valid?'valid':'invalid';
    if(displayMode==='fullscreen'&&valid){
      for(const r of rects){
        const x=Math.max(0,r.x),y=Math.max(0,r.y),endX=Math.min(width,r.x+r.width),endY=Math.min(height,r.y+r.height),w=endX-x,h=endY-y;
        if(w<=0||h<=0)continue;
        // A wide composer can float a short distance from an edge. A tooltip
        // in the middle must not remove half the page. Clip reported bounds.
        const band=w>=width*.5&&h<=height*.5,edgeGap=Math.min(32,height*.06),side=h>=height*.65&&w<=width*.35;
        if(band&&y<=edgeGap)top=Math.max(top,endY);
        else if(band&&height-endY<=edgeGap)bottom=Math.max(bottom,height-y);
        else if(side&&x<=1)left=Math.max(left,endX);
        else if(side&&width-endX<=1)right=Math.max(right,width-x);
        else floating.push({x,y,right:endX,bottom:endY});
      }
      root.dataset.hostOcclusion='reported';
    }else if(displayMode==='fullscreen'&&platform==='mobile'){bottom=88;root.dataset.hostOcclusion='mobile-fallback'}
    else if(displayMode==='fullscreen'&&['web','desktop'].includes(platform)){bottom=72;root.dataset.hostOcclusion='fallback'}
    else root.dataset.hostOcclusion='none';
    for(const [side,value] of Object.entries({top,bottom,left,right}))setPx('--host-occlusion-'+side,value);
    revealFocus();
  }
  function refreshLayout(){
    if(disposed)return;
    dashboard.hostContextChanged?.();
  }
  function resize(){
    if(disposed||resizeFrame)return;
    resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;updateOcclusion()});
  }
  function setTheme(theme){
    if(theme!==lastTheme){
      // On a theme-only update, stale host color tokens must not override its
      // new theme. Fonts/geometry keep their previous values; missing colors
      // fall back to the app's paired theme tokens until the host supplies them.
      if(lastTheme)for(const key of hostVariables){if(key.startsWith('--color-')||key.startsWith('--shadow-')){root.style.removeProperty(key);hostVariables.delete(key)}}
      applyDocumentTheme(theme);lastTheme=theme;
    }
  }
  function updateSystemTheme(){if(!disposed&&!hostTheme){setTheme(systemTheme.matches?'dark':'light');refreshLayout()}}
  function apply(context={}){
    if(disposed)return;context=context||{};
    const changedFont=Object.entries(context.styles?.variables||{}).some(([key,value])=>key.startsWith('--font-')&&value!==undefined&&root.style.getPropertyValue(key).trim()!==String(value).trim());
    const changedFaces=context.styles?.css&&Object.hasOwn(context.styles.css,'fonts')&&context.styles.css.fonts!==lastFonts;
    if(changedFont||changedFaces)dashboard.beforeHostFontReflow?.();
    if(context.theme)hostTheme=context.theme;
    setTheme(hostTheme||(systemTheme.matches?'dark':'light'));
    if(context.styles?.variables){
      applyHostStyleVariables(context.styles.variables);
      for(const [key,value] of Object.entries(context.styles.variables))if(value!==undefined)hostVariables.add(key);
    }
    if(context.styles?.css && Object.hasOwn(context.styles.css,'fonts')){
      const fonts=context.styles.css.fonts;
      if(fonts!==lastFonts){
        // ext-apps 1.7.5 applyHostFonts only installs once per document. Remove
        // that iframe-local style element on an actual replacement and use the
        // official helper again, including for a later font reset.
        document.getElementById('__mcp-host-fonts')?.remove();
        if(fonts)applyHostFonts(fonts);lastFonts=fonts;
      }
    }
    if(Object.hasOwn(context,'safeAreaInsets'))for(const edge of ['top','right','bottom','left']){
      const value=context.safeAreaInsets?.[edge];
      if(Number.isFinite(value))setPx('--safe-area-'+edge,value);else root.style.removeProperty('--safe-area-'+edge);
    }
    if(context.platform){platform=context.platform;root.dataset.hostPlatform=platform}
    if(context.deviceCapabilities)for(const key of ['touch','hover']){
      const value=context.deviceCapabilities[key];if(typeof value==='boolean')root.dataset[key==='touch'?'hostTouch':'hostHover']=String(value);
    }
    if(context.displayMode){displayMode=context.displayMode;root.dataset.displayMode=displayMode}
    updateOcclusion();refreshLayout();
  }
  document.addEventListener('focusin',revealFocus);
  window.addEventListener('resize',resize,{passive:true});
  systemTheme.addEventListener?.('change',updateSystemTheme);
  return {apply,teardown(){disposed=true;cancelAnimationFrame(resizeFrame);cancelAnimationFrame(focusFrame);document.removeEventListener('focusin',revealFocus);window.removeEventListener('resize',resize);systemTheme.removeEventListener?.('change',updateSystemTheme)}};
}

if(parent!==window){
  const app=new App({name:'personal-inbox',version:PACKAGE.version},{availableDisplayModes:['fullscreen']},{autoResize:false});
  const extensions=new OpenAIExtensions(app);
  const dashboard=mountDashboard(app);
  const host=mountHostContext(app,extensions,dashboard);
  let disposed=false;
  const teardown=()=>{if(disposed)return;disposed=true;host.teardown();dashboard.teardown()};
  app.onhostcontextchanged=host.apply;
  app.onteardown=async()=>{teardown();return {}};
  app.connect().then(()=>{if(!disposed){host.apply(app.getHostContext());dashboard.refresh({force:true})}}).catch(()=>{
    if(disposed)return;
    teardown();
    const main=document.querySelector('#content');
    if(main)main.textContent='Couldn’t connect to ChatGPT. Reopen Inbox.';
  });
}else{
  document.querySelector('#content').textContent='Open Inbox from ChatGPT to view your private work.';
}
