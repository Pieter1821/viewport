/** The styles and script that make states work in a web page. */

export const STATE_CSS = `.el{position:relative;width:100%;height:100%;container-type:inline-size}
.hit{position:absolute;pointer-events:auto}
.state{position:absolute;container-type:inline-size;pointer-events:none;transition:opacity var(--ms,200ms) ease,visibility var(--ms,200ms)}
.state.off{opacity:0;visibility:hidden;pointer-events:none}
.state>svg,.state>.group,.state>.tilt{width:100%;height:100%}
.el[data-click]{cursor:pointer}
.el.press{transition:filter .12s ease}.el.press:hover{filter:brightness(.93)}.el.press:active{filter:brightness(.85)}
.el.open,.over:has(.el.open),.layer:has(.el.open),.group:has(.el.open){z-index:60}
.flow section:has(.el.open){position:relative;z-index:60}
@media (prefers-reduced-motion:reduce){.state{transition:none}}`;

export const STATE_JS = `(()=>{const cur={},hover={},down={},timers={},toggled={};
const all=id=>document.querySelectorAll('.el[data-el="'+CSS.escape(id)+'"]');
const acts=(el,on)=>JSON.parse(el.dataset.on||"[]").filter(a=>a.trigger===on);
function show(id){all(id).forEach(el=>{const layers=[...el.children],states=layers.filter(c=>c.classList.contains("state")),names=states.map(c=>c.dataset.state),base=cur[id]||"";let s=base;
if(!base&&down[id]&&names.includes("Pressed"))s="Pressed";else if(!base&&hover[id]&&names.includes("Hover"))s="Hover";if(!names.includes(s))s="";
states.forEach(c=>c.classList.toggle("off",c.dataset.state!==s));el.classList.toggle("open",!!base)})}
function set(id,s){cur[id]=s;clearTimeout(timers[id]);show(id);const el=all(id)[0];
if(el&&s)acts(el,"after").filter(a=>a.from===s).forEach(a=>{timers[id]=setTimeout(()=>set(a.target,a.state),a.delay)})}
document.querySelectorAll(".el").forEach(el=>{const id=el.dataset.el;
el.addEventListener("pointerenter",()=>{hover[id]=1;show(id)});el.addEventListener("pointerleave",()=>{hover[id]=down[id]=0;show(id)});
el.addEventListener("pointerdown",()=>{down[id]=1;show(id)});el.addEventListener("pointerup",()=>{down[id]=0;show(id)});
if(el.dataset.click!==undefined)el.addEventListener("keydown",e=>{if(e.target===el&&(e.key==="Enter"||e.key===" ")){e.preventDefault();el.click()}})});
addEventListener("click",e=>{const el=e.target.closest(".el[data-click]"),done=new Set();
if(el)acts(el,"click").forEach(a=>{const shut=a.toggle&&cur[a.target]===a.state;toggled[a.target]=a.toggle&&!a.keep&&!shut;done.add(a.target);set(a.target,shut?"":a.state)});
for(const id in toggled)if(toggled[id]&&!done.has(id)&&!e.target.closest('.el[data-el="'+CSS.escape(id)+'"]')){toggled[id]=false;set(id,"")}});
})();`;
