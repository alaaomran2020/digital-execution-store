export const HTML=`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>منتجات وأدوات جاهزة لشغلك | Digital Execution</title>
<link rel="icon" href="https://digital-execution.cc/favicon/favicon.svg">
<meta name="description" content="منتجات رقمية جاهزة وأدوات وملفات مجانية تساعدك تنظم شغلك وتشتغل أسرع، من غير تعقيد.">
<style>
@font-face{font-family:"DE Sans";font-weight:400;font-display:swap;src:url('https://digital-execution.cc/assets/fonts/ibm-plex-sans-arabic-arabic-400-normal.woff2') format('woff2')}
@font-face{font-family:"DE Sans";font-weight:600 900;font-display:swap;src:url('https://digital-execution.cc/assets/fonts/ibm-plex-sans-arabic-arabic-600-normal.woff2') format('woff2')}
@font-face{font-family:"DE Display";font-weight:700 900;font-display:swap;src:url('https://digital-execution.cc/assets/fonts/alexandria-arabic-700-normal.woff2') format('woff2')}
:root{--navy:#0b1c2e;--navy2:#12293f;--primary:#245de9;--primary2:#1948bf;--accent:#4c43dc;--terra:#a84a26;--terra-ink:#8d3c1e;--sand:#f6ecdb;--sand2:#f0e2cb;--bg:#fbf7f0;--ink:#17233b;--muted:#465872;--line:#e7dccb;--success:#13765d}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;overflow-x:hidden;font-family:"DE Sans",Tahoma,Arial,sans-serif;background:var(--bg);color:var(--ink);line-height:1.7}
button,.btn{min-height:44px;font:inherit;background:var(--primary);color:#fff;border:0;border-radius:12px;padding:11px 20px;cursor:pointer;text-decoration:none;font-weight:700;display:inline-flex;align-items:center;justify-content:center;gap:8px;transition:.2s;box-shadow:0 5px 14px #245de920}
button:hover,.btn:hover{transform:translateY(-1px)}
.ghost{background:#f7f0e4;color:var(--ink);box-shadow:none}
header{position:sticky;top:0;z-index:20;background:rgba(251,247,240,.97);backdrop-filter:blur(12px);border-bottom:1px solid #e6d7bf}
header:after{content:"";display:block;height:10px;background:repeating-linear-gradient(45deg,#a84a2622 0 2px,transparent 2px 14px),repeating-linear-gradient(-45deg,#a84a2622 0 2px,transparent 2px 14px)}
.announce{background:var(--sand2);color:var(--ink);font-size:13px;font-weight:600}
.announce .hwrap{padding:7px 20px;justify-content:space-between}.announce span:last-child{color:var(--terra-ink);letter-spacing:.14em;font-size:11px}
.hwrap{max-width:1220px;margin:auto;padding:12px 20px;display:flex;align-items:center;gap:18px}
.logo{display:flex;align-items:center;gap:11px;text-decoration:none;color:var(--ink)}
.mark{width:44px;height:44px;border-radius:12px;background:linear-gradient(135deg,#17357f,#4c43dc);color:#fff;display:grid;place-items:center;font-weight:900;font-size:16px;letter-spacing:.04em;flex:none;font-family:"DE Display",sans-serif}

.logo b{font-family:"DE Display",sans-serif;font-size:18px;line-height:1.2;display:block}.logo small{color:var(--muted);font-size:12px}
nav{display:flex;gap:4px;margin-inline-start:auto}nav a{padding:9px 14px;border-radius:11px;text-decoration:none;font-weight:600;color:#33465f}nav a:hover{background:var(--sand)}
.cartbtn{white-space:nowrap}.cartbtn span{background:#fff;color:var(--primary2);border-radius:99px;padding:0 8px;font-size:13px}
.hero{background:radial-gradient(ellipse 70% 60% at 78% 8%,#f6e7cf,transparent 70%),radial-gradient(ellipse 55% 45% at 6% 92%,#f6e7cf88,transparent 72%),linear-gradient(120deg,var(--sand),var(--bg) 72%);color:var(--ink);border-bottom:1px solid #e6d7bf}
.hgrid{max-width:1220px;margin:auto;padding:64px 20px 56px;display:grid;grid-template-columns:1.25fr .85fr;gap:44px;align-items:center}
.badge{display:inline-flex;gap:8px;align-items:center;background:#fff;border:1px solid var(--line);color:var(--terra-ink);padding:6px 14px;border-radius:99px;font-size:13.5px;font-weight:600}
.badge i{width:8px;height:8px;border-radius:50%;background:var(--terra)}
.hero h1{font-family:"DE Display",sans-serif;font-size:clamp(30px,4vw,48px);line-height:1.45;margin:18px 0 12px;font-weight:900}.hero h1 em{font-style:normal;color:var(--terra)}
.hero p{color:var(--muted);font-size:18px;margin:0 0 26px;max-width:560px}
.search{display:flex;gap:10px;background:#fff;padding:8px;border-radius:18px;max-width:620px;border:1px solid var(--line);box-shadow:0 18px 45px #233b6814}
.search input{flex:1;border:0;outline:0;font:inherit;padding:8px 12px;min-width:0;color:var(--ink);background:transparent;margin:0}
.search select{border:0;background:#f7f0e4;border-radius:12px;font:inherit;padding:8px;color:var(--ink);max-width:150px;width:auto;margin:0}
.stats{display:flex;gap:34px;margin-top:34px;flex-wrap:wrap}.stats b{font-size:26px;display:block;line-height:1.2}.stats small{color:var(--muted)}
.panel{background:#fff;border:1px solid var(--line);border-radius:20px;padding:24px;box-shadow:0 18px 45px #233b680c}
.panel h3{margin:0 0 4px}.panel p{font-size:14.5px;margin:0 0 8px;color:var(--muted)}
.mini{display:flex;gap:13px;align-items:center;background:var(--bg);border:1px solid var(--line);border-radius:16px;padding:13px 15px;margin-top:11px}
.mini .ic{width:42px;height:42px;flex:none;border-radius:12px;display:grid;place-items:center;font-weight:900;color:#fff}
.mini b{display:block;line-height:1.4}.mini small{color:var(--muted)}.mini .pr{margin-inline-start:auto;font-weight:800;color:var(--terra-ink);white-space:nowrap}
main{max-width:1220px;margin:auto;padding:10px 20px 30px}section{margin:52px 0}
.shead{margin-bottom:22px}.shead h2{font-family:"DE Display",sans-serif;font-size:clamp(23px,2.6vw,32px);margin:0;font-weight:800;position:relative;padding-bottom:10px}.shead h2:after{content:"";position:absolute;inset-inline-start:0;bottom:0;width:46px;height:3px;border-radius:2px;background:var(--terra)}.shead p{margin:2px 0 0;color:var(--muted)}
.kicker{color:var(--terra-ink);font-weight:800;font-size:13.5px;display:flex;align-items:center;gap:8px}.kicker:before{content:"";width:7px;height:7px;background:var(--terra);transform:rotate(45deg)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(262px,1fr));gap:20px}
.card{background:#fff;border:1px solid var(--line);border-radius:16px;box-shadow:0 12px 28px #233b6810;overflow:hidden;display:flex;flex-direction:column;transition:.22s}
.card:hover{transform:translateY(-4px);box-shadow:0 8px 22px #245de91a}
.cover{height:138px;position:relative;display:flex;align-items:flex-end;padding:16px;color:#fff;overflow:hidden}
.cover:before{content:"";position:absolute;width:190px;height:190px;border-radius:50%;background:#ffffff22;inset:-90px auto auto -50px}
.cover:after{content:"";position:absolute;width:120px;height:120px;border-radius:50%;border:22px solid #ffffff1c;inset:auto -40px -70px auto}
.cover .big{font-size:52px;font-weight:900;line-height:1;position:relative;z-index:1;text-shadow:0 4px 18px #0005}
.chip{position:absolute;top:14px;inset-inline-start:14px;z-index:2;background:#ffffffe6;color:var(--navy);font-size:12.5px;font-weight:800;padding:4px 12px;border-radius:99px}
.free{position:absolute;top:14px;inset-inline-end:14px;z-index:2;background:var(--sand2);color:var(--terra-ink);font-size:12.5px;font-weight:900;padding:4px 12px;border-radius:99px}
.cbody{padding:18px;display:flex;flex-direction:column;gap:8px;flex:1}
.cbody h3{margin:0;font-size:18.5px;line-height:1.5}.cbody p{margin:0;color:var(--muted);font-size:14.5px}.muted{color:var(--muted)}
.feats{list-style:none;margin:4px 0;padding:0;font-size:13.5px;color:#3c526e}.feats li:before{content:"✓ ";color:var(--success);font-weight:900}
.cfoot{margin-top:auto;padding-top:12px;border-top:1px dashed var(--line);display:flex;align-items:center;gap:10px}
.price{font-size:23px;font-weight:900}.price small{font-size:13px;color:var(--muted);font-weight:600}
.cfoot .btn,.cfoot button{margin-inline-start:auto;padding:10px 16px}
.plain{background:#fff;border:1px solid var(--line);border-radius:20px;padding:24px;margin-top:20px}.plain h3{margin-top:0}
input,select,textarea{font:inherit;padding:12px 14px;border-radius:13px;border:1.5px solid var(--line);background:#fbfcfe;color:var(--ink);width:100%;margin:6px 0;outline:0}
input:focus,select:focus,textarea:focus{border-color:var(--primary);box-shadow:0 0 0 3px #245de933;background:#fff}
.row{display:flex;gap:12px;flex-wrap:wrap;align-items:center}.row>*{flex:1;min-width:180px}.row button{flex:none}
.out{background:#e9f9f4;border:1px solid #bdeadd;color:#065f4c;border-radius:14px;padding:14px 16px;font-weight:700;margin-top:14px}
.steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:20px}
.step{background:#fff;border:1px solid var(--line);border-radius:20px;padding:24px}
.step .n{width:46px;height:46px;border-radius:12px;background:linear-gradient(135deg,#17357f,#4c43dc);color:#fff;display:grid;place-items:center;font-size:20px;font-weight:900;margin-bottom:13px}
.step h3{margin:0 0 6px}.step p{margin:0;color:var(--muted);font-size:14.5px}
.acctwrap{display:grid;grid-template-columns:1fr 1fr;gap:20px;align-items:start}.acctwrap .plain{margin-top:0}
footer{background:var(--navy);color:#f2e7d5;margin-top:70px}
.fwrap{max-width:1220px;margin:auto;padding:44px 20px;display:flex;gap:30px;flex-wrap:wrap;justify-content:space-between}
footer b{color:#fff;font-size:18px}footer a{color:#d8c9ae;text-decoration:none;display:block;margin-top:7px}footer a:hover{color:#fff}
dialog{border:0;border-radius:24px;padding:26px;max-width:470px;width:92vw;color:var(--ink);box-shadow:0 30px 70px #0007}
dialog::backdrop{background:#081426aa}
.line{display:flex;justify-content:space-between;gap:14px;padding:9px 0;border-bottom:1px dashed var(--line)}
.toast{position:fixed;bottom:22px;inset-inline-start:50%;transform:translateX(50%) translateY(90px);background:var(--navy);color:#fff;padding:13px 22px;border-radius:15px;font-weight:700;z-index:50;transition:.3s;max-width:92vw;text-align:center}
.toast.on{transform:translateX(50%)}
.empty{grid-column:1/-1;text-align:center;padding:44px 20px;background:#fff;border:1.5px dashed #c9d6e6;border-radius:20px;color:var(--muted)}
@media(max-width:900px){.hgrid{grid-template-columns:1fr;padding:42px 20px}.panel{display:none}.acctwrap{grid-template-columns:1fr}nav{display:none}}
@media(max-width:560px){.hgrid{padding:36px 16px 40px}.hero h1{font-size:30px}.stats{gap:18px}.stats b{font-size:21px}.badge{font-size:12.5px}.grid{grid-template-columns:1fr}.search{flex-wrap:wrap}.search select{max-width:none;flex:1}.search button{flex:1}.stats{gap:22px}.logo small{display:none}.hwrap{padding:10px 14px}main{padding-inline:14px}.hero p{font-size:16px}}

.hactions{display:flex;align-items:center;gap:10px;margin-inline-start:auto}
.acctbtn{background:#fff;color:var(--ink);border:1px solid var(--line);box-shadow:none}
.acctbtn:hover{border-color:#d8c9ae;background:#fffdf8}
.burger{display:none;background:#fff;color:var(--ink);border:1px solid var(--line);box-shadow:none;width:44px;height:44px;padding:0;font-size:20px}
nav a.active{background:var(--sand);color:var(--terra-ink)}
.announce .trust{display:flex;gap:18px;align-items:center}
.announce .trust b{color:var(--terra-ink)}
footer{position:relative;overflow:hidden}
footer:before{content:"";display:block;height:10px;background:repeating-linear-gradient(45deg,#a84a2644 0 2px,transparent 2px 14px),repeating-linear-gradient(-45deg,#a84a2644 0 2px,transparent 2px 14px)}
.fgrid{max-width:1220px;margin:auto;padding:56px 20px 34px;display:grid;grid-template-columns:1.5fr 1fr 1fr 1.2fr;gap:38px}
.fbrand .logo{color:#fff}.fbrand .logo small{color:#cbbfa8}
.fbrand p{color:#d8c9ae;max-width:360px;margin:16px 0 0;font-size:15px}
.fcol h4{margin:4px 0 14px;color:#fff;font-size:16px;font-family:"DE Display",sans-serif;position:relative;padding-bottom:9px}
.fcol h4:after{content:"";position:absolute;inset-inline-start:0;bottom:0;width:34px;height:3px;border-radius:2px;background:var(--terra)}
.fcol a{color:#d8c9ae;text-decoration:none;display:flex;align-items:center;gap:8px;padding:5px 0;font-size:15px}
.fcol a:before{content:"";width:6px;height:6px;background:#a84a26;transform:rotate(45deg);flex:none}
.fcol a:hover{color:#fff}
.ftrust{display:grid;gap:10px}
.ftrust div{background:#ffffff0d;border:1px solid #ffffff1c;border-radius:14px;padding:12px 14px;color:#eadfc9;font-size:14.5px}
.ftrust b{color:#fff;display:block;font-size:15px}
.fbottom{border-top:1px solid #ffffff1c}
.fbottom .hwrap{padding:18px 20px;justify-content:space-between;color:#cbbfa8;font-size:13.5px;flex-wrap:wrap}
.fbottom a{color:#eadfc9;text-decoration:none;font-weight:700}
@media(max-width:900px){.burger{display:grid;place-items:center}.acctbtn{display:none}
 nav{position:absolute;top:100%;inset-inline:12px;margin:8px 0 0;background:#fff;border:1px solid var(--line);border-radius:18px;box-shadow:0 24px 55px #233b6826;padding:10px;flex-direction:column;gap:2px}
 nav.open{display:flex}nav a{padding:13px 16px;font-size:16px}
 .fgrid{grid-template-columns:1fr 1fr;padding:44px 20px 28px}}
@media(max-width:560px){.announce .trust span:not(:first-child){display:none}.announce span:last-child{display:none}
 .fgrid{grid-template-columns:1fr;gap:28px;padding:40px 16px 24px}.fbottom .hwrap{justify-content:center;text-align:center}
 .logo b{font-size:16px}.cartbtn{padding:10px 14px}}

/* Hallmark-inspired refinement: editorial hierarchy, asymmetry, tactile detail — original DE identity preserved */
::selection{background:#a84a26;color:#fff}
:focus-visible{outline:3px solid #245de966;outline-offset:3px;border-radius:8px}
.hero{position:relative;overflow:hidden}
.hero:before{content:"تنفيذ";position:absolute;inset-inline-end:-.15em;bottom:-.32em;font-family:"DE Display",sans-serif;font-size:clamp(120px,18vw,260px);font-weight:900;line-height:1;color:#a84a260d;letter-spacing:-.04em;pointer-events:none}
.hgrid{position:relative;grid-template-columns:1.35fr .72fr;gap:56px;padding:76px 20px 68px}
.hero h1{font-size:clamp(34px,4.6vw,56px);line-height:1.38;letter-spacing:-.015em;max-width:680px}
.hero h1 em{position:relative;white-space:nowrap}
.hero h1 em:after{content:"";position:absolute;inset-inline:0;bottom:.08em;height:.22em;background:#f0d9b8;z-index:-1;transform:skewX(-12deg)}
.badge{box-shadow:3px 3px 0 #e7dccb}
.search{border-radius:16px;box-shadow:8px 8px 0 #efe3cf,0 18px 45px #233b6812}
.stats{border-top:1px solid #e0d0b6;padding-top:20px;max-width:620px}
.stats>div{position:relative;padding-inline-end:28px}
.stats>div:not(:last-child):after{content:"";position:absolute;inset-inline-end:0;top:6px;width:7px;height:7px;background:var(--terra);transform:rotate(45deg);opacity:.55}
.panel{transform:rotate(-1.2deg);border-radius:14px;box-shadow:12px 14px 0 #efe3cf,0 24px 50px #233b6814}
.panel h3{font-family:"DE Display",sans-serif;font-size:21px}
.mini{border-radius:12px;background:#fffdf8}
main section{position:relative}
.shead{display:grid;grid-template-columns:minmax(0,1fr) minmax(220px,.45fr);align-items:end;gap:28px;border-bottom:1px solid var(--line);padding-bottom:18px}
.shead p{justify-self:end;max-width:380px}
.kicker{letter-spacing:.02em}
.grid{gap:22px}
.card{border-radius:14px;box-shadow:0 1px 0 #fff inset,0 14px 30px #233b680d}
.card:nth-child(3n+2){transform:translateY(10px)}
.card:hover{transform:translateY(-3px) rotate(-.25deg);box-shadow:10px 12px 0 #f3e8d5,0 18px 36px #233b6816}
.cover{height:126px}
.cover:before{border-radius:18px;transform:rotate(18deg)}
.cover .big{font-family:"DE Display",sans-serif;font-size:58px}
.chip,.free{border-radius:8px}
.step{border-radius:14px;box-shadow:8px 8px 0 #f3e8d5}
.step:nth-child(2){transform:translateY(12px)}
.plain{border-radius:14px}
@media(max-width:900px){.hgrid{grid-template-columns:1fr}.shead{grid-template-columns:1fr;gap:6px}.shead p{justify-self:start}.card:nth-child(3n+2),.step:nth-child(2){transform:none}}
@media(max-width:560px){.hgrid{padding:44px 16px 48px}.hero h1{font-size:34px}.search{box-shadow:5px 5px 0 #efe3cf}.stats>div{padding-inline-end:20px}}
@media(prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}.card:hover,.panel{transform:none}}

.filters{display:flex;gap:9px;flex-wrap:wrap;align-items:center;margin:0 0 18px}
.fchip{background:#fff;color:var(--ink);border:1px solid var(--line);box-shadow:none;padding:9px 16px}
.fchip.on{background:var(--terra);color:#fff;border-color:var(--terra)}
.count{margin-inline-start:auto;color:var(--muted);font-weight:700}
.meta{display:flex;gap:7px;flex-wrap:wrap}.meta span{background:#f7f0e4;border:1px solid var(--line);border-radius:8px;padding:3px 9px;font-size:12.5px;color:#5b4a35;font-weight:700}
.cardacts{display:flex;gap:8px;align-items:center}.detailsbtn{background:#fff;color:var(--terra-ink);border:1px solid #e3c9b8;box-shadow:none;padding:9px 13px}
.trustgrid{display:grid;gap:10px;margin:14px 0}.trustgrid div{background:#fffdf8;border:1px solid var(--line);border-radius:12px;padding:11px 13px}.trustgrid b{display:block}
.relgrid{display:grid;gap:9px}.rel{display:flex;gap:10px;align-items:center;border:1px solid var(--line);border-radius:12px;padding:10px 12px}.rel b{flex:1}.rel button{padding:8px 12px}
.bundle{background:var(--sand);border:1px solid #e3c9b8;border-radius:14px;padding:15px;margin-top:14px}
.prices{background:#fff;border:1px solid var(--line);border-radius:16px;overflow:hidden}
.prow{display:grid;grid-template-columns:1fr auto auto;gap:14px;align-items:center;padding:14px 18px;border-bottom:1px solid var(--line)}
.prow:last-child{border:0}.prow small{color:var(--muted);display:block}.prow .amt{font-weight:900;white-space:nowrap}.prow button{padding:8px 13px}
.freeband{background:linear-gradient(120deg,#0b1c2e,#17357f);color:#fff;border-radius:18px;padding:28px;display:flex;gap:20px;align-items:center;justify-content:space-between;flex-wrap:wrap;box-shadow:10px 12px 0 #efe3cf}
.freeband h2{font-family:"DE Display",sans-serif;margin:0 0 6px}.freeband p{margin:0;color:#eadfc9;max-width:680px}
@media(max-width:560px){.count{margin-inline-start:0;width:100%}.prow{grid-template-columns:1fr auto}.prow button{grid-column:1/-1}.freeband{padding:22px}}
 .sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.skip{position:fixed;top:-60px;inset-inline-start:16px;z-index:100;background:var(--navy);color:#fff;padding:12px 18px;border-radius:0 0 12px 12px}.skip:focus{top:0}
.card:focus-within{outline:3px solid #245de955;outline-offset:3px}
.quality{max-width:1220px;margin-inline:auto;display:grid;grid-template-columns:repeat(3,1fr);gap:0;border-block:1px solid var(--line);margin:34px 0 0}
.quality div{padding:18px 20px}.quality div+div{border-inline-start:1px solid var(--line)}.quality b{font-family:"DE Display",sans-serif;display:block}.quality span{color:var(--muted);font-size:14px}
@media(max-width:700px){html,body{max-width:100%;overflow-x:hidden}.announce .hwrap{overflow:hidden}.announce .trust{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.hwrap{min-width:0}.logo{min-width:0}.hero h1{overflow-wrap:anywhere}.search{max-width:100%}.quality{width:calc(100% - 28px);grid-template-columns:1fr}.quality div+div{border-inline-start:0;border-top:1px solid var(--line)}}

/* Visible redesign v2 — dark editorial hero, showcase, featured cards */
body{background:linear-gradient(#fbf7f0,#f6ecdb 420px,#fbf7f0 900px)}
.hero{background:radial-gradient(circle at 12% 18%,#a84a2655,transparent 34%),radial-gradient(circle at 88% 90%,#245de955,transparent 38%),linear-gradient(135deg,#071524,#0b1c2e 55%,#17357f);color:#fff;border:0}
.hero:before{color:#ffffff10}
.hero p{color:#d8e2f2}.badge{background:#ffffff14;border-color:#ffffff33;color:#f0d9b8;box-shadow:none}
.hero h1 em{color:#f0b27a}.hero h1 em:after{background:#a84a26}
.search{box-shadow:0 24px 60px #0008;border:0}
.stats{border-color:#ffffff2a}.stats small{color:#b9c7dc}.stats b{color:#fff}
.panel{color:var(--ink);background:linear-gradient(160deg,#fff,#fff7ea);transform:rotate(-1deg);box-shadow:16px 18px 0 #a84a26,0 30px 70px #0009;border:0;padding:26px}
.panel:before{content:"لوحة شغلك";display:inline-block;background:var(--navy);color:#f0d9b8;border-radius:99px;padding:3px 12px;font-size:12px;font-weight:900;margin-bottom:10px}
.mini{box-shadow:0 8px 20px #233b6812}
.quickcats{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}
.quickcats button{min-height:38px;padding:7px 14px;border-radius:99px;background:#ffffff16;border:1px solid #ffffff35;box-shadow:none;font-size:14px}
.quickcats button:hover{background:#a84a26}
.quality{background:#fff;border:1px solid var(--line);border-radius:18px;box-shadow:0 18px 45px #233b6812;margin-top:-28px;position:relative;z-index:3;width:min(1220px,calc(100% - 40px))}
main section{margin:68px 0}
.shead h2{font-size:clamp(28px,3.4vw,42px)}
#store .grid{grid-template-columns:repeat(3,1fr)}
#store .card:first-child{grid-column:span 2;flex-direction:row}
#store .card:first-child .cover{width:46%;height:auto;min-height:280px}
#store .card:first-child .cbody{padding:26px}
#store .card:first-child h3{font-size:26px}
.card{border:0;box-shadow:0 18px 42px #233b6814}
.cover{height:164px}
.cover .big{font-size:76px;opacity:.92}
.cbody{padding:22px}.price{color:var(--terra-ink);font-size:27px}
#tools,#prices{background:#fff;border:1px solid var(--line);border-radius:28px;padding:34px;box-shadow:0 20px 50px #233b680d}
.freeband{padding:38px;border-radius:28px}
.step{background:var(--navy);color:#fff;border:0}.step p{color:#cbd8ea}
@media(max-width:900px){#store .grid{grid-template-columns:1fr 1fr}#store .card:first-child{grid-column:span 2}.panel{display:block;max-width:560px}}
@media(max-width:560px){.hgrid{padding:38px 16px 64px}.hero h1{font-size:36px}.quality{margin-top:-22px;width:calc(100% - 28px)}#store .grid{grid-template-columns:1fr}#store .card:first-child{grid-column:auto;flex-direction:column}#store .card:first-child .cover{width:auto;min-height:190px}#tools,#prices{padding:22px 16px;border-radius:20px}.panel{transform:none;box-shadow:8px 10px 0 #a84a26}}

/* Phase 4: selling product details */
dialog{max-width:640px;max-height:92dvh;overflow:auto;padding:0}
#dlgBody{padding:22px 22px 8px}
dialog>div:last-child{padding:0 22px 20px}
.pcover{width:100%;aspect-ratio:8/5;object-fit:cover;border-radius:16px;border:1px solid var(--line)}
.pvalue{font-size:19px;font-weight:800;line-height:1.6;margin:12px 0 4px}
.buybar{position:sticky;bottom:0;background:#fff;border-top:1px solid var(--line);padding:12px 0 14px;display:flex;gap:10px;align-items:center;margin-top:16px}
.buybar .price{white-space:nowrap}.buybar button{flex:1;padding:14px}
.faq details{border:1px solid var(--line);border-radius:12px;padding:11px 14px;margin-top:9px;background:#fffdf8}
.faq summary{font-weight:800;cursor:pointer}.faq p{margin:8px 0 2px;color:var(--muted)}
.buysteps{margin:8px 0;padding-inline-start:22px;color:#3c526e}.buysteps li{margin:5px 0}
</style></head><body><a class="skip" href="#main">تخطي للمحتوى</a>
<header><div class="announce"><div class="hwrap"><span class="trust"><span><b>✓</b> أدوات عملية. أفكار واضحة. تنفيذ يليق بشغلك.</span><span>دفعة واحدة</span><span>تنزيل آمن من حسابك</span></span><span dir="ltr">MADE FOR YOUR NEXT STEP</span></div></div><div class="hwrap">
<a class="logo" href="#" aria-label="Digital Execution — الرئيسية"><span class="mark" dir="ltr">DE</span><span><b dir="ltr">Digital Execution</b><small>أدوات رقمية وخدمات تصميم</small></span></a>
<nav id="mainNav" aria-label="التنقل الرئيسي"><a href="#store" class="active">المنتجات</a><a href="#free" onclick="setType(\'free\')">جرّب مجانًا</a><a href="#prices">الأسعار</a><a href="#tools">أدوات مجانية</a><a href="#resources">ملفات مجانية</a><a href="#how">إزاي بنشتغل؟</a></nav>
<div class="hactions"><a class="btn acctbtn" href="#account">حسابك</a><button class="cartbtn" onclick="showCart()" aria-label="افتح سلتك">سلتك <span id="cc">٠</span></button><button type="button" class="burger" onclick="toggleNav()" aria-label="افتح القائمة" aria-expanded="false" aria-controls="mainNav" id="burger">☰</button></div>
</div></header>
<div class="hero"><div class="hgrid"><div>
<span class="badge"><i></i> جاهز للشغل على طول — من غير شرح ولا تعقيد</span>
<h1>منتجات وأدوات جاهزة لشغلك<br><em>من مكان واحد</em></h1>
<p>أنظمة وباكدجات عربية متكاملة تدير شغلك من مكان واحد — سعر واضح ودفعة واحدة، من غير اشتراك شهري.</p>
<form class="search" role="search" onsubmit="event.preventDefault();go('store')"><label class="sr-only" for="q">دوّر على منتج أو أداة</label><input id="q" type="search" autocomplete="off" placeholder="دوّر على منتج أو أداة…" oninput="render()">
<label class="sr-only" for="cat">اختار المجال</label><select id="cat" onchange="render()"><option value="">كل المجالات</option><option value="operations">تشغيل ومخزون</option><option value="business">إدارة أعمال</option><option value="creative">تصميم</option><option value="commerce">بيع أونلاين</option><option value="health">عيادات</option><option value="professional">خدمات مهنية</option><option value="education">تعليم</option><option value="agriculture">زراعة</option></select>
<button type="submit">دوّر</button></form>
<div class="quickcats" aria-label="تصنيفات سريعة"><button type="button" onclick="document.getElementById('cat').value='operations';render();go('store')">تشغيل ومخزون</button><button type="button" onclick="document.getElementById('cat').value='business';render();go('store')">إدارة أعمال</button><button type="button" onclick="document.getElementById('cat').value='creative';render();go('store')">تصميم</button><button type="button" onclick="setType('free');go('store')">مجاني</button></div><p style="margin:16px 0 0"><a class="btn" href="#free" onclick="setType(\'free\')">جرّب مجانًا الأول</a> <a class="btn ghost" href="#prices">شوف كل الأسعار</a></p><div class="stats"><div><b id="stP">١٠</b><small>منتجات جاهزة</small></div><div><b id="stT">٤</b><small>أدوات مجانية</small></div><div><b id="stR">٣</b><small>ملفات مجانية</small></div><div><b>دقيقة</b><small>وتبدأ شغل</small></div></div>
</div>
<div class="panel"><h3>منتجات مختارة لشغلك</h3><p>منتجات عملية اتعملت عشان توفر وقتك من أول يوم.</p><div id="topList"></div></div>
</div></div>
<div class="quality" aria-label="ليه تختارنا"><div><b>سعر واضح</b><span>دفعة واحدة، من غير اشتراكات</span></div><div><b>يشتغل لوحده</b><span>من أول فتح، من غير شرح</span></div><div><b>محفوظ عندك</b><span>تنزيلاتك وفواتيرك في حسابك</span></div></div><main id="main" tabindex="-1">
<section id="free"><div class="freeband"><div><div class="kicker" style="color:#f0d9b8">جرّب قبل الشراء</div><h2>ابدأ مجانًا، وادفع بس لما تتأكد</h2><p>أدوات وملفات مجانية تشتغل على طول، وكل واحدة موصلة بالمنتج المدفوع الأقرب لاحتياجك. الرابط ده قابل للمشاركة: <b dir="ltr">#free</b></p></div><button onclick="setType('free');go('store')">اعرض المجاني كله</button></div></section>
<section id="store"><div class="shead"><div class="kicker">المتجر</div><h2>منتجات جاهزة تشتغل على طول</h2><p>كل منتج معمول يشتغل لوحده، من غير ما تحتاج شرح أو دعم فني.</p></div>
<div class="filters" role="group" aria-label="تصفية المنتجات"><button type="button" aria-pressed="true" class="fchip on" data-type="all" onclick="setType('all')">الكل</button><button type="button" aria-pressed="false" class="fchip" data-type="paid" onclick="setType('paid')">مدفوع</button><button type="button" aria-pressed="false" class="fchip" data-type="free" onclick="setType('free')">مجاني</button><span class="count" id="resultCount" role="status" aria-live="polite">بنجهز النتائج…</span></div>
<div class="grid" id="products"><div class="empty">بنجهز المنتجات…</div></div></section>
<section id="tools"><div class="shead"><div class="kicker">من غير ما تدفع حاجة</div><h2>أدوات مجانية، جرّبها دلوقتي</h2><p>بتشتغل هنا في الموقع على طول، وبياناتك مش بتطلع بره جهازك.</p></div>
<div class="grid" id="toolGrid"></div>
<div class="plain" id="toolBox"><h3>اختار أداة من فوق ونبدأ</h3><p class="muted" style="margin:0">حاسبة ربح، حاسبة خصم، عداد كلمات، أو كلمة مرور قوية — كلها مجانية.</p></div></section>
<section id="resources"><div class="shead"><div class="kicker">هدية مننا ليك</div><h2>ملفات وقوالب مجانية</h2><p>نزّلها واستخدمها في شغلك على طول.</p></div>
<div class="grid" id="resGrid"></div></section>
<section id="prices"><div class="shead"><div class="kicker">من غير مفاجآت</div><h2>كل الأسعار في مكان واحد</h2><p>دفعة واحدة، والسعر اللي يظهر عند إتمام الشراء هو السعر النهائي قبل أي كوبون خصم تطبقه بنفسك.</p></div><div class="prices" id="priceList"></div></section>
<section id="how"><div class="shead"><div class="kicker">ببساطة</div><h2>إزاي بنشتغل؟</h2></div>
<div class="steps">
<div class="step"><div class="n">١</div><h3>اختار اللي يناسب شغلك</h3><p>تصفح المنتجات أو جرّب الأدوات والملفات المجانية الأول.</p></div>
<div class="step"><div class="n">٢</div><h3>ادفع بأمان</h3><p>حوّل على فودافون كاش وابعت إثبات التحويل على واتساب، وبعد تأكيد وصول المبلغ يبدأ التسليم.</p></div>
<div class="step"><div class="n">٣</div><h3>نزّل وابدأ</h3><p>يوصلك رابط تحميل على واتساب بعد تأكيد الدفع، والمنتج جاهز للشغل من أول فتح.</p></div>
</div></section>
<section id="account"><div class="shead"><div class="kicker">حسابك عندنا</div><h2>مشترياتك وفواتيرك في مكان واحد</h2><p>اعمل حسابك في ثواني، وكل اللي اشتريته هيفضل محفوظ عندك.</p></div>
<div class="acctwrap"><div class="plain" id="acct"></div>
<div class="plain"><h3>ليه تعمل حساب؟</h3><ul class="feats"><li>روابط تنزيل منتجاتك محفوظة ومؤمّنة</li><li>فواتيرك وسجل مشترياتك في أي وقت</li><li>تكمل شراءك من أي جهاز</li></ul></div></div></section>
<section id="adminSec" hidden><div class="shead"><h2>لوحة الإدارة</h2></div><div class="plain" id="admin" style="margin-top:0"></div></section>
</main>
<footer><div class="fgrid">
<div class="fbrand"><a class="logo" href="#"><span class="mark" dir="ltr">DE</span><span><b dir="ltr">Digital Execution</b><small>أدوات رقمية وخدمات تصميم</small></span></a>
<p>منتجات وأدوات رقمية عملية، معمولة عشان تشتغل لوحدها من أول فتح وتوفر وقتك — من غير شرح ولا دعم فني.</p></div>
<div class="fcol"><h4>تصفح</h4><a href="#free">جرّب قبل الشراء</a><a href="#prices">كل الأسعار</a><a href="#store">المنتجات الجاهزة</a><a href="#tools">أدوات مجانية</a><a href="#resources">ملفات وقوالب مجانية</a><a href="#how">إزاي بنشتغل؟</a></div>
<div class="fcol"><h4>حسابك</h4><a href="#account">دخول / حساب جديد</a><a href="#account">مشترياتك وفواتيرك</a><a href="#account">روابط التنزيل الآمنة</a><a href="mailto:contact@digital-execution.cc">كلمنا على البريد</a></div>
<div class="fcol"><h4>ليه تختارنا؟</h4><div class="ftrust"><div><b>سعر واضح، دفعة واحدة</b>من غير اشتراكات ولا مفاجآت.</div><div><b>جاهز للشغل على طول</b>نزّل وابدأ في دقيقة.</div><div><b>محفوظ في حسابك</b>فواتيرك وتنزيلاتك في مكان واحد.</div></div></div>
</div><div class="fbottom"><div class="hwrap"><span>© <span id="yr"></span> <span dir="ltr">Digital Execution</span> — كل الحقوق محفوظة</span><span>أدوات عملية. أفكار واضحة. تنفيذ يليق بشغلك.</span><a href="#">ارجع لفوق ↑</a></div></div></footer>
<dialog id="dlg" aria-labelledby="dlgTitle"><div id="dlgBody"></div><div style="margin-top:16px"><button class="ghost" onclick="dlg.close()">اقفل</button></div></dialog>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<script>
let cart=JSON.parse(localStorage.cart||'[]'),token=localStorage.token||'',data={products:[],tools:[],resources:[]};
const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const ar=n=>Number(n).toLocaleString('ar-EG');
const CATS={operations:'تشغيل ومخزون',business:'إدارة أعمال',creative:'تصميم',commerce:'بيع أونلاين',health:'عيادات',professional:'خدمات مهنية',education:'تعليم',agriculture:'زراعة'};
const NAMES={'restock-desk':'ريستوك ديسك — إدارة المخزون وإعادة الطلب'};
const COLORS=['linear-gradient(140deg,#17357f,#4c43dc)','linear-gradient(140deg,#0d2a5e,#245de9)','linear-gradient(140deg,#123a63,#0e7c86)','linear-gradient(140deg,#8d3c1e,#c4703f)','linear-gradient(140deg,#0b1c2e,#245de9)','linear-gradient(140deg,#17357f,#a84a26)','linear-gradient(140deg,#12293f,#4c43dc)','linear-gradient(140deg,#0d2a5e,#0e7c86)'];
const ERR={invalid_credentials:'راجع البريد وكلمة المرور، وكلمة المرور لازم تكون ٨ حروف أو أكتر',email_exists:'البريد ده مسجل عندنا قبل كده، جرّب تسجل دخول',invalid_login:'البريد أو كلمة المرور مش صح',coupon_invalid:'الكوبون ده مش شغال، راجعه وجرّب تاني',unauthorized:'سجّل دخولك الأول عشان نكمل',not_entitled:'المنتج ده مش في مشترياتك المدفوعة',payment_unavailable:'الدفع الإلكتروني لسه مش مفعّل، طلبك اتسجل ولسه ما اتدفعش',rate_limited:'استنى دقيقة وجرّب تاني',cart_invalid:'راجع سلتك وجرّب تاني'};
const emsg=e=>ERR[e.message]||'حصلت مشكلة، جرّب تاني بعد شوية';
const pname=p=>NAMES[p.id]||p.name;
function toast(m){const t=$('toast');t.textContent=m;t.classList.add('on');setTimeout(()=>t.classList.remove('on'),2600)}
function go(id){document.getElementById(id).scrollIntoView({behavior:'smooth'})}
async function api(p,o={}){const r=await fetch(p,{...o,headers:{'content-type':'application/json',authorization:'Bearer '+token}});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'error');return j}
function trackF(step,productId){try{const utm=new URLSearchParams(location.search).get('utm_source');
 const src=utm||(document.referrer?new URL(document.referrer).hostname:'');
 fetch('/api/platform/track',{method:'POST',headers:{'content-type':'application/json'},keepalive:true,
 body:JSON.stringify({step,productId:productId||null,source:src})}).catch(()=>{})}catch(e){}}
let typeFilter=(location.hash=='#free'||new URLSearchParams(location.search).get('filter')=='free')?'free':'all';
const norm=v=>String(v||'').toLowerCase().replace(/[ً-ٰٟ]/g,'').replace(/[إأآا]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/ؤ/g,'و').replace(/ئ/g,'ي');
function setType(t){typeFilter=t;document.querySelectorAll('.fchip').forEach(b=>{const on=b.dataset.type==t;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});render()}
async function load(){try{data=await api('/api/catalog')}catch(e){$('products').innerHTML='<div class="empty">مش قادرين نعرض المنتجات دلوقتي، حدّث الصفحة وجرّب تاني.</div>';return}
 document.querySelectorAll('.fchip').forEach(b=>{const on=b.dataset.type==typeFilter;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
 $('stP').textContent=ar(data.products.length);$('stT').textContent=ar(data.tools.length);$('stR').textContent=ar(data.resources.length);
 $('topList').innerHTML=data.products.slice(0,3).map((p,i)=>'<div class="mini"><span class="ic" style="background:'+COLORS[i%8]+'">'+esc(pname(p).trim()[0]||'د')+'</span><span><b>'+esc(pname(p))+'</b><small>'+esc(CATS[p.cat]||'منتج رقمي')+'</small></span><span class="pr">'+ar(p.price)+' جنيه</span></div>').join('');
 $('toolGrid').innerHTML=data.tools.map((t,i)=>toolCard(t,i)).join('');
 $('resGrid').innerHTML=data.resources.map((r,i)=>resCard(r,i)).join('');
 renderPrices();render();$('cc').textContent=ar(cart.length);renderAcct();
 trackF('visit');
 const camp=new URLSearchParams(location.search).get('utm_campaign');
 if(camp&&data.products.some(p=>p.id==camp))details(camp);
 if(typeFilter=='free')setTimeout(()=>go('free'),50);}
function meta(p){return '<div class="meta"><span>'+esc(p.format||'حزمة رقمية جاهزة')+'</span><span>'+esc(p.language||'عربي')+'</span><span>'+esc(p.updated||'الإصدار الحالي')+'</span><span>تنزيل آمن</span></div>'}
function productCard(p,i){return '<article class="card"><div class="cover" style="background:'+COLORS[i%8]+'"><span class="chip">'+esc(CATS[p.cat]||'منتج رقمي')+'</span><span class="big">'+esc(pname(p).trim()[0]||'د')+'</span></div><div class="cbody"><h3>'+esc(pname(p))+'</h3><p>'+esc(p.desc)+'</p>'+meta(p)+'<ul class="feats">'+(p.features||[]).slice(0,3).map(f=>'<li>'+esc(f)+'</li>').join('')+'</ul><div class="cfoot"><span class="price">'+ar(p.price)+' <small>جنيه</small></span><span class="cardacts"><button class="detailsbtn" onclick="details(\\''+p.id+'\\')">التفاصيل</button><button onclick="add(\\''+p.id+'\\')">حط في السلة</button></span></div></div></article>'}
function toolCard(t,i){return '<article class="card"><div class="cover" style="background:'+COLORS[(i+3)%8]+'"><span class="free">مجاني</span><span class="big">'+esc(t.name.trim()[0])+'</span></div><div class="cbody"><h3>'+esc(t.name)+'</h3><p>'+esc(t.desc)+'</p><div class="meta"><span>أداة في المتصفح</span><span>بياناتك على جهازك</span></div><div class="cfoot"><span class="price" style="color:var(--success)">مجانًا</span><button onclick="tool(\\''+t.kind+'\\')">استخدمها دلوقتي</button></div></div></article>'}
function resCard(r,i){return '<article class="card"><div class="cover" style="background:'+COLORS[(i+5)%8]+'"><span class="free">مجاني</span><span class="big">'+esc(r.name.trim()[0])+'</span></div><div class="cbody"><h3>'+esc(r.name)+'</h3><p>'+esc(r.desc)+'</p><div class="meta"><span>ملف '+esc(r.format||'')+'</span><span>جاهز للتنزيل</span></div><div class="cfoot"><span class="muted">من غير دفع</span><a class="btn" href="/api/resource/'+r.id+'">نزّله مجانًا</a></div></div></article>'}
function render(){if(!data.products.length&&!data.tools.length)return;const q=norm($('q').value),cat=$('cat').value;
 const match=x=>!q||norm(x.name+' '+x.desc+' '+(x.slug||'')).includes(q);
 const paid=data.products.filter(p=>(!cat||p.cat==cat)&&match(p));
 const free=[...data.tools.filter(match).map((t,i)=>toolCard(t,i)),...data.resources.filter(match).map((r,i)=>resCard(r,i))];
 let cards=[],shown=0,total=data.products.length+data.tools.length+data.resources.length;
 if(typeFilter=='free'){cards=free;shown=free.length;total=data.tools.length+data.resources.length}
 else if(typeFilter=='paid'){cards=paid.map(productCard);shown=paid.length;total=data.products.length}
 else{cards=[...paid.map(productCard),...free];shown=cards.length}
 $('resultCount').textContent='بيعرض '+ar(shown)+' من '+ar(total);
 $('products').innerHTML=cards.join('')||'<div class="empty">مفيش حاجة مطابقة لبحثك. جرّب كلمة تانية، أو <a href="#free" onclick="setType(\\'free\\')">ابدأ بالعيّنات المجانية</a>.</div>'}
function renderPrices(){const rows=data.products.map(p=>'<div class="prow"><span><b>'+esc(pname(p))+'</b><small>'+esc(CATS[p.cat]||'منتج رقمي')+' — دفعة واحدة</small></span><span class="amt">'+ar(p.price)+' جنيه</span><button onclick="add(\\''+p.id+'\\')">حط في السلة</button></div>');
 rows.push('<div class="prow"><span><b>الأدوات والملفات المجانية</b><small>جرّب قبل الشراء</small></span><span class="amt" style="color:var(--success)">مجانًا</span><button class="ghost" onclick="setType(\\'free\\');go(\\'store\\')">جرّبها</button></div>');
 $('priceList').innerHTML=rows.join('')}
function details(id){const p=data.products.find(x=>x.id==id);if(!p)return;trackF('product_view',id);
 const rel=data.products.filter(x=>x.id!=id).sort((a,b)=>(b.cat==p.cat)-(a.cat==p.cat)||a.price-b.price).slice(0,3);
 const manual=p.id=='restock-desk';
 const wa='https://wa.me/201011673107?text='+encodeURIComponent('أهلًا، عايز أطلب: '+pname(p)+' — السعر: '+p.price+' جنيه');
 $('dlgBody').innerHTML=(p.image?'<img class="pcover" src="/'+esc(p.image)+'" alt="غلاف '+esc(pname(p))+'" loading="lazy">':'')
 +'<h3 id="dlgTitle" style="margin:14px 0 0;font-size:24px">'+esc(pname(p))+'</h3>'
 +'<p class="pvalue">'+esc(p.desc)+'</p>'+meta(p)
 +(p.audience?'<div class="trustgrid"><div><b>لمن المنتج ده؟</b>'+esc(p.audience)+'.</div></div>':'')
 +((p.features||[]).length?'<h4>جواه إيه؟</h4><ul class="feats">'+p.features.map(f=>'<li>'+esc(f)+'</li>').join('')+'</ul>':'')
 +'<div class="trustgrid"><div><b>هتستلم إيه بالظبط؟</b>'+(p.includes||['المنتج كاملًا بصيغته الرقمية']).map(esc).join('، ')+' — الإصدار '+esc(p.version||'الحالي')+'.</div>'
 +'<div><b>إزاي تشتري وتستلم؟</b><ol class="buysteps"><li>حط المنتج في السلة وكمّل الطلب من حسابك، أو اطلب على واتساب على طول.</li><li>حوّل '+ar(p.price)+' جنيه على فودافون كاش <b dir="ltr">01011673107</b>.</li><li>ابعت إثبات التحويل على واتساب، وهنأكد وصول المبلغ من سجل المحفظة.</li><li>'+(manual?'التسليم يدوي: المنتج يوصلك على واتساب بعد تأكيد الدفع.':'يوصلك رابط تحميل على واتساب بعد تأكيد الدفع، وتنزّل المنتج بنفسك.')+'</li></ol></div></div>'
 +(p.trial?'<p><a class="btn ghost" href="'+esc(p.trial)+'" target="_blank" rel="noopener">جرّب النسخة التجريبية مجانًا</a></p>':'')
 +'<div class="faq"><h4>أسئلة بتتكرر</h4>'
 +'<details><summary>فيه اشتراك شهري؟</summary><p>لأ. '+ar(p.price)+' جنيه مرة واحدة، والسعر اللي في السلة هو النهائي قبل أي كوبون تطبقه بنفسك.</p></details>'
 +'<details><summary>إمتى أستلم المنتج؟</summary><p>'+(manual?'بعد ما نأكد وصول التحويل في المحفظة، بنبعتلك المنتج يدوي على واتساب.':'بعد ما نأكد وصول التحويل في المحفظة، يوصلك رابط تحميل على واتساب. التسليم بعد تأكيد وصول المبلغ فعليًا، مش بصورة التحويل لوحدها.')+'</p></details>'
 +'<details><summary>التحديثات؟</summary><p>مفيش وعد بتحديثات مدى الحياة؛ أي تحديث رسمي هيتعلن بشروطه وقت صدوره. الإصدار الحالي '+esc(p.version||'')+'.</p></details>'
 +'<details><summary>الترخيص والدعم؟</summary><p>'+esc(p.license||'استخدام شخصي أو داخل نشاطك، من غير إعادة بيع أو مشاركة الملفات')+'. '+esc(p.support||'معمول يشتغل لوحده من أول فتح')+'.</p></details></div>'
 +'<p style="margin:14px 0 0"><a href="'+esc(p.url||'#')+'">شوف صفحة المنتج الكاملة بالصور والتفاصيل ←</a></p>'
 +'<h4>منتجات قريبة من احتياجك</h4><div class="relgrid">'+rel.map(r=>'<div class="rel"><b>'+esc(pname(r))+'<small class="muted" style="display:block">'+ar(r.price)+' جنيه</small></b><button class="ghost" onclick="details(\\''+r.id+'\\')">شوفه</button></div>').join('')+'</div>'
 +'<div class="buybar"><span class="price">'+ar(p.price)+' <small>جنيه مرة واحدة</small></span><button onclick="add(\\''+p.id+'\\')">حط في السلة</button><a class="btn ghost" href="'+wa+'" target="_blank" rel="noopener">اطلب واتساب</a></div>';
 $('dlg').showModal()}
function addBundle(a,b){[a,b].forEach(id=>{if(!cart.find(x=>x.id==id)){cart.push({id,qty:1});trackF('add_to_cart',id)}});localStorage.cart=JSON.stringify(cart);$('cc').textContent=ar(cart.length);showCart()}
function add(id){if(!cart.find(x=>x.id==id)){cart.push({id,qty:1});trackF('add_to_cart',id);toast('اتضاف لسلتك')}else toast('المنتج ده في سلتك أصلًا');
 localStorage.cart=JSON.stringify(cart);$('cc').textContent=ar(cart.length);showCart()}
async function showCart(){let h='<h3 id="dlgTitle" style="margin-top:0">سلتك</h3>';
 if(!cart.length)h+='<p class="muted">سلتك فاضية لسه. شوف المنتجات وحط اللي يناسبك.</p>';
 else{try{const c=await api('/api/cart/price',{method:'POST',body:JSON.stringify({items:cart,coupon:localStorage.coupon||''})});
  h+=c.lines.map(l=>'<div class="line"><span>'+esc(NAMES[l.id]||l.name)+'</span><b>'+ar(l.price)+' جنيه</b></div>').join('');
  if(c.discount)h+='<div class="line"><span>خصم الكوبون</span><b style="color:var(--success)">− '+ar(c.discount)+' جنيه</b></div>';
  h+='<div class="line" style="border:0;font-size:18px"><span>الإجمالي</span><b>'+ar(c.total)+' جنيه</b></div>';
  h+='<div class="row" style="margin-top:10px"><input id="coupon" placeholder="عندك كوبون خصم؟ اكتبه هنا" value="'+esc(localStorage.coupon||'')+'"><button class="ghost" onclick="localStorage.coupon=document.getElementById(\\'coupon\\').value.trim();showCart()">طبّق الخصم</button></div>';
  h+='<button style="width:100%;margin-top:14px;padding:14px" onclick="checkout()">كمّل الشراء وادفع</button><p class="muted" style="font-size:13px;text-align:center">هنأكد حالة الدفع في حسابك قبل ما يبقى الطلب مدفوع.</p>';
 }catch(e){h+='<p>'+esc(emsg(e))+'</p><button class="ghost" onclick="localStorage.coupon=\\'\\';showCart()">شيل الكوبون وجرّب تاني</button>'}}
 $('dlgBody').innerHTML=h;$('dlg').showModal()}
async function checkout(){trackF('checkout_start');if(!token){$('dlg').close();go('account');toast('سجّل دخولك الأول عشان تكمل الشراء');return}
 let o;try{o=await api('/api/platform/orders',{method:'POST',body:JSON.stringify({items:cart,coupon:localStorage.coupon||''})})}
 catch(e){toast(emsg(e));return}
 try{const paid=await api('/api/pay/sandbox',{method:'POST',body:JSON.stringify({orderId:o.id})});
 cart=[];localStorage.cart='[]';localStorage.coupon='';$('cc').textContent=ar(0);
 $('dlgBody').innerHTML='<h3 style="margin-top:0">تمام، طلبك اكتمل ✓</h3><p class="muted">فاتورتك محفوظة في حسابك، ونزّل منتجاتك من هنا:</p>'+paid.lines.map(l=>'<button style="margin:5px" onclick="dl(\\''+l.id+'\\')">نزّل '+esc(NAMES[l.id]||l.name)+'</button>').join('');load()}
 catch(e){if(e.message!='payment_unavailable'){toast(emsg(e));return}
 const names=o.lines.map(l=>NAMES[l.id]||l.name).join('، ');
 const wa='https://wa.me/201011673107?text='+encodeURIComponent('أهلًا، عملت طلب في المتجر: '+names+' — الإجمالي: '+o.total+' جنيه — رقم الطلب: '+(o.invoice||'')+'. هبعت إثبات تحويل فودافون كاش هنا.');
 cart=[];localStorage.cart='[]';localStorage.coupon='';$('cc').textContent=ar(0);
 $('dlgBody').innerHTML='<h3 style="margin-top:0">طلبك اتسجل ✓ باقي خطوة الدفع</h3>'
 +'<p class="muted">رقم طلبك <b>'+esc(o.invoice||'')+'</b> والإجمالي <b>'+ar(o.total)+' جنيه</b>. الطلب لسه ما اتدفعش، ودي خطوات إتمامه:</p>'
 +'<ol class="buysteps"><li>حوّل <b>'+ar(o.total)+' جنيه</b> على فودافون كاش <b dir="ltr">01011673107</b>.</li><li>ابعت إثبات التحويل على واتساب من الزر اللي تحت.</li><li>بعد تأكيد وصول المبلغ في المحفظة، يوصلك رابط التحميل على واتساب (وReStock Desk تسليمه يدوي على واتساب).</li></ol>'
 +'<a class="btn" style="width:100%;padding:14px" href="'+wa+'" target="_blank" rel="noopener">ابعت إثبات التحويل على واتساب</a>'
 +'<p class="muted" style="font-size:13px">مش بنطلب منك الرقم السري للمحفظة ولا أي كود تحقق. طلبك محفوظ في حسابك بحالة «لسه ما اتدفعش» لحد ما نأكد الدفع.</p>';load()}}
async function dl(id){try{const t=await api('/api/download-token',{method:'POST',body:JSON.stringify({productId:id})});location.href=t.url}catch(e){toast(emsg(e))}}
function renderAcct(){if(token){api('/api/me').then(m=>{$('acct').innerHTML='<h3>أهلًا بيك</h3><p class="muted">'+esc(m.user.email)+'</p>'+(m.orders.length?m.orders.map(o=>'<div class="line"><span>طلب بتاريخ '+new Date(o.createdAt).toLocaleDateString('ar-EG')+'</span><b>'+ar(o.total)+' جنيه — '+(o.status=='paid'?'مدفوع ✓':'لسه ما اتدفعش')+'</b></div>'+(o.status=='paid'?o.lines.map(l=>'<button class="ghost" style="margin:4px" onclick="dl(\\''+l.id+'\\')">نزّل '+esc(NAMES[l.id]||l.name)+'</button>').join(''):'')).join(''):'<p class="muted">لسه ما اشتريتش حاجة. أول منتج ليك مستنيك فوق.</p>')+'<button class="ghost" style="margin-top:14px" onclick="localStorage.token=\\'\\';token=\\'\\';load()">تسجيل الخروج</button>';
  if(m.user.role=='admin')renderAdmin()}).catch(()=>{token='';localStorage.token=''});return}
 $('acct').innerHTML='<h3>ادخل حسابك أو اعمل حساب جديد</h3><label class="sr-only" for="email">بريدك الإلكتروني</label><input id="email" type="email" autocomplete="email" placeholder="بريدك الإلكتروني"><label class="sr-only" for="pw">كلمة المرور</label><input id="pw" type="password" autocomplete="current-password" placeholder="كلمة المرور (٨ حروف أو أكتر)"><div class="row" style="margin-top:8px"><button onclick="auth(\\'/api/login\\')">تسجيل الدخول</button><button class="ghost" onclick="auth(\\'/api/register\\')">حساب جديد</button></div>'}
async function auth(p){try{if(p.endsWith('register'))await api(p,{method:'POST',body:JSON.stringify({email:$('email').value,password:$('pw').value})});
 const r=await api('/api/login',{method:'POST',body:JSON.stringify({email:$('email').value,password:$('pw').value})});
 token=r.token;localStorage.token=token;toast('أهلًا بيك، تم تسجيل دخولك');load()}catch(e){toast(emsg(e))}}
const STEP_AR={visit:'زيارة المتجر',product_view:'مشاهدة منتج',add_to_cart:'إضافة للسلة',checkout_start:'بدء إتمام الشراء',order_created:'إنشاء طلب',payment_confirmed:'تأكيد دفع',delivery_download:'تحميل التسليم'};
function funnelHtml(f,title){if(!f||!f.hasData)return '<h4>'+title+'</h4><p class="muted">لا بيانات بعد — القياس الداخلي يبدأ يجمع من أول زيارة بعد النشر.</p>';
 let h='<h4>'+title+'</h4>'+f.funnel.map(x=>'<div class="line"><span>'+STEP_AR[x.step]+'</span><b>'+ar(x.count)+(x.conversion==null?'':' — تحويل '+ar(x.conversion)+'٪ من الخطوة اللي قبلها')+'</b></div>').join('');
 if(f.topViewed.length)h+='<p class="muted">الأعلى مشاهدة: '+f.topViewed.map(x=>esc(NAMES[x.id]||x.name)+' ('+ar(x.count)+')').join('، ')+'</p>';
 if(f.topOrdered.length)h+='<p class="muted">الأعلى طلبًا: '+f.topOrdered.map(x=>esc(NAMES[x.id]||x.name)+' ('+ar(x.count)+')').join('، ')+'</p>';
 if(f.sources.length)h+='<p class="muted">مصادر الزيارة: '+f.sources.map(x=>esc(x.source=='direct'?'مباشر':x.source)+' ('+ar(x.count)+')').join('، ')+'</p>';
 return h}
async function renderAdmin(){const a=await api('/api/admin');$('adminSec').hidden=false;
 $('admin').innerHTML='<p>الطلبات: <b>'+ar(a.analytics.orders)+'</b> — المدفوعة: <b>'+ar(a.analytics.paid)+'</b> — الإيراد: <b>'+ar(a.analytics.revenue)+' جنيه</b> — العملاء: <b>'+ar(a.users.length)+'</b></p>'
 +funnelHtml(a.analytics.funnel7,'قمع الطلب — آخر ٧ أيام')+funnelHtml(a.analytics.funnel30,'قمع الطلب — آخر ٣٠ يومًا')
 +'<p class="muted">قياس داخلي مجمّع يوميًا: عدّادات فقط، من غير هوية زائر أو كوكيز أو أدوات خارجية.</p>'
 +'<h4>مولّد روابط الحملة المقاسة</h4><p class="muted">اختر المنتج والقناة، وانسخ الرابط وحطه في المنشور. كل زيارة منه تظهر في مصادر القمع فوق بصيغة قناة-منتج، والرابط يفتح تفاصيل المنتج على طول.</p>'
 +'<div class="row"><select id="campP" onchange="campGen()">'+a.products.filter(p=>p.published).map(p=>'<option value="'+esc(p.id)+'">'+esc(NAMES[p.id]||p.name)+'</option>').join('')+'</select>'
 +'<select id="campC" onchange="campGen()"><option value="facebook">فيسبوك — الصفحة</option><option value="groups">مجموعات فيسبوك</option><option value="whatsapp">واتساب</option><option value="email">بريد إلكتروني</option></select></div>'
 +'<div class="row" style="margin-top:8px"><input id="campUrl" readonly dir="ltr" style="text-align:left"><button onclick="campCopy()">انسخ الرابط</button></div>'
 +'<h4>الطلبات وتأكيد الدفع اليدوي</h4>'+(a.orders.length?a.orders.slice().reverse().map(o=>'<div class="line"><span>'+esc(o.invoice||'')+' — '+o.lines.map(l=>esc(NAMES[l.id]||l.name)).join('، ')+'</span><b>'+ar(o.total)+' جنيه — '+(o.status=='paid'?'مدفوع ✓':'لسه ما اتدفعش')+'</b></div>'
 +(o.status=='paid'?'<div class="row"><button class="ghost" onclick="reissue(\\''+o.id+'\\')">رابط تسليم جديد</button><button class="ghost" onclick="revokeD(\\''+o.id+'\\')">إلغاء الرابط</button></div>'
 :'<div class="row"><input id="ph-'+o.id+'" placeholder="واتساب العميل 01xxxxxxxxx" value="'+esc(o.phone||'')+'"><button onclick="confirmPay(\\''+o.id+'\\')">أكّد الدفع وابعت التسليم</button></div>')).join(''):'<p class="muted">لسه مفيش طلبات.</p>')
 +'<div id="waBox"></div><h4>إضافة أو تعديل منتج</h4><div class="row"><input id="an" placeholder="اسم المنتج"><input id="ap" type="number" placeholder="السعر بالجنيه"><button onclick="addProduct()">احفظ المنتج</button></div>';campGen()}
function campGen(){const p=$('campP'),c=$('campC');if(!p||!c)return;
 $('campUrl').value=location.origin+'/?utm_source='+c.value+'-'+p.value+'&utm_medium=campaign&utm_campaign='+p.value+'#store'}
async function campCopy(){const i=$('campUrl');try{await navigator.clipboard.writeText(i.value);toast('اتنسخ رابط الحملة')}catch(e){i.select();document.execCommand('copy');toast('اتنسخ رابط الحملة')}}
async function confirmPay(id){try{const r=await api('/api/platform/admin/confirm',{method:'POST',body:JSON.stringify({orderId:id,phone:document.getElementById('ph-'+id).value})});
 toast('اتأكد الدفع واتعمل رابط التسليم');showWa(r);renderAdmin()}catch(e){toast(emsg(e))}}
async function reissue(id){try{const r=await api('/api/admin/delivery/reissue',{method:'POST',body:JSON.stringify({orderId:id})});
 toast('اتعمل رابط جديد والقديم اتلغى');showWa(r)}catch(e){toast(emsg(e))}}
async function revokeD(id){try{await api('/api/admin/delivery/revoke',{method:'POST',body:JSON.stringify({orderId:id})});toast('اتلغى رابط التسليم')}catch(e){toast(emsg(e))}}
function showWa(r){if(r.whatsappUrl)$('waBox').innerHTML='<p><a href="'+esc(r.whatsappUrl)+'" target="_blank" rel="noopener"><button>ابعت رابط التسليم واتساب للعميل</button></a></p>';
 else if(r.url)$('waBox').innerHTML='<p class="muted">رابط التسليم: '+esc(location.origin+r.url)+'</p>'}
async function addProduct(){const name=$('an').value.trim();if(!name||!$('ap').value){toast('اكتب اسم المنتج وسعره الأول');return}
 const id='p-'+Date.now();await api('/api/admin/upsert',{method:'POST',body:JSON.stringify({kind:'products',item:{id,slug:id,name,desc:'',price:+$('ap').value,cat:'business',published:true,url:'/products/'+id+'/',features:[]}})});toast('اتحفظ المنتج');load()}
function tool(k){const b=$('toolBox');
 if(k=='calculator')b.innerHTML='<h3>حاسبة الربح والهامش</h3><div class="row"><input id="a" type="number" placeholder="تكلفة المنتج بالجنيه"><input id="c" type="number" placeholder="سعر البيع بالجنيه"><button onclick="calcProfit()">احسب لي</button></div><div id="out"></div>';
 if(k=='discount')b.innerHTML='<h3>حاسبة الخصم</h3><div class="row"><input id="a" type="number" placeholder="السعر قبل الخصم"><input id="c" type="number" placeholder="نسبة الخصم ٪"><button onclick="calcDisc()">احسب لي</button></div><div id="out"></div>';
 if(k=='text')b.innerHTML='<h3>عداد الكلمات</h3><textarea id="a" rows="4" placeholder="الصق أو اكتب النص هنا…" oninput="countWords()"></textarea><div id="out"></div>';
 if(k=='password')b.innerHTML='<h3>كلمة مرور قوية</h3><p class="muted">بتتولد على جهازك، ومش بتتبعت لأي مكان.</p><button onclick="genPw()">اعمل لي كلمة مرور</button><div id="out"></div>';
 b.scrollIntoView({behavior:'smooth',block:'center'})}
function calcProfit(){const a=+$('a').value,c=+$('c').value;if(!c){$('out').innerHTML='<div class="out">اكتب سعر البيع الأول.</div>';return}
 $('out').innerHTML='<div class="out">ربحك في القطعة: '+ar(c-a)+' جنيه — ونسبة الهامش: '+ar(Math.round((c-a)/c*100))+'٪</div>'}
function calcDisc(){const a=+$('a').value,c=+$('c').value;$('out').innerHTML='<div class="out">السعر بعد الخصم: '+ar(Math.round(a*(1-c/100)))+' جنيه — وهتوفر '+ar(Math.round(a*c/100))+' جنيه</div>'}
function countWords(){const v=$('a').value.trim();$('out').innerHTML='<div class="out">'+ar(v?v.split(/\s+/).length:0)+' كلمة — '+ar($('a').value.length)+' حرف</div>'}
function genPw(){const chars='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#';
 $('out').innerHTML='<div class="out" dir="ltr" style="text-align:left;word-break:break-all">'+[...crypto.getRandomValues(new Uint8Array(16))].map(x=>chars[x%chars.length]).join('')+'</div>'}
function toggleNav(){const n=$('mainNav'),open=n.classList.toggle('open');$('burger').setAttribute('aria-expanded',open)}
document.querySelectorAll('#mainNav a').forEach(a=>a.addEventListener('click',()=>{document.querySelectorAll('#mainNav a').forEach(x=>x.classList.remove('active'));a.classList.add('active');$('mainNav').classList.remove('open')}));
$('yr').textContent=new Date().getFullYear().toLocaleString('ar-EG',{useGrouping:false});
load();
</script></body></html>`;
