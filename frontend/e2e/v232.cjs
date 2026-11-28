const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {join} = require('node:path');

const url = process.env.EVENTLY_URL || 'http://127.0.0.1:8092';
(async () => {
  const browser = await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE || undefined,args:['--no-sandbox']});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:1000},locale:'it-IT'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const api=async(path,body)=>{
      const response=body===undefined?await page.request.get(url+'/api'+path):await page.request.post(url+'/api'+path,{data:body});
      assert.ok(response.ok(),await response.text());
      return response.json();
    };
    assert.equal((await api('/events')).length,0,'Usare un database sintetico vuoto');
    const milano=(await api('/v23/catalog/market',{name:'Milano'})).id;
    const sicilia=(await api('/v23/catalog/market',{name:'Sicilia'})).id;
    const aperitivo=(await api('/v23/catalog/format',{name:'Aperitivo'})).id;
    const club=(await api('/v23/catalog/format',{name:'Club'})).id;
    const fixture=[
      ['Aperitivo di gennaio','2026-01-02',milano,aperitivo,'free',[1,2,3]],
      ['Club di Milano','2026-01-08',milano,club,'paid',[1,2,4]],
      ['Club in Sicilia','2026-01-15',sicilia,club,'paid',[2,4,5]],
      ['Aperitivo di febbraio','2026-02-03',milano,aperitivo,'free',[1,5,6]],
      ['Ingresso misto','2026-02-12',sicilia,club,'mixed',[1,2,6]],
      ['Serata primavera','2026-03-10',milano,club,'free',[1,4,7]],
      ['Incontro da classificare','2026-04-10',null,null,null,[7]],
    ];
    for(const [name,date,market_id,format_id,entry_mode,participants] of fixture) {
      const event=await api('/events',{name,date,participant_value_cents:2000,classification:{market_id,format_id,entry_mode,occurrence:'held',attendance_coverage:name==='Incontro da classificare'?'incomplete':'complete'}});
      const body='Nome completo,Email\n'+participants.map(id=>'Profilo Sintetico '+id+',p'+id+'@example.test').join('\n')+'\n';
      const response=await page.request.post(url+'/api/events/'+event.id+'/import',{multipart:{status:'confirmed',
        file:{name:'sintetico.csv',mimeType:'text/csv',buffer:Buffer.from(body)}}});
      assert.ok(response.ok(),await response.text());
    }
    await page.goto(url);
    const button=name=>page.getByRole('button',{name,exact:true});
    const section=name=>page.getByRole('region',{name,exact:true});
    const screenshot=async name=>{
      if(process.env.EVENTLY_SCREENSHOTS) await page.screenshot({path:join(process.env.EVENTLY_SCREENSHOTS,name+'.png'),fullPage:true});
    };
    await button('Community Insights').click();
    await section('Acquisizione & Crescita').getByText('Presenze confermate',{exact:true}).waitFor();
    await screenshot('acquisizione');
    await page.getByRole('button',{name:'Aperitivo di gennaio · Nuovi · 3',exact:true}).press('Enter');
    await page.locator('tbody').getByText('Profilo Sintetico 1',{exact:true}).waitFor();
    assert.equal(await page.locator('tbody tr').count(),3);
    await button('Community Insights').click();
    await page.getByLabel('Periodo dal',{exact:true}).fill('2026-01-01');
    await button('Fidelizzazione').click();
    await section('Fidelizzazione').getByText('Seconda partecipazione · Totale',{exact:true}).waitFor();
    assert.equal(await page.getByLabel('Periodo dal',{exact:true}).inputValue(),'2026-01-01');
    await page.getByRole('group',{name:/Percentuale mensile/}).waitFor();
    await screenshot('fidelizzazione');
    await page.getByLabel('Finestra di osservazione',{exact:true}).selectOption('5');
    await button('Comportamenti & Format').click();
    await section('Comportamenti & Format').getByRole('heading',{name:/Aperitivo · Gratuito → Club/}).waitFor();
    await screenshot('format');
    await page.getByLabel('Presenze minime',{exact:true}).selectOption('3');
    await button('Mercati & Community').click();
    await section('Mercati & Community').getByText('Persone uniche globali',{exact:true}).waitFor();
    await page.getByRole('button',{name:/Milano \+ Sicilia/}).waitFor();
    await screenshot('mercati');
    const report=page.waitForEvent('download');
    await page.getByRole('link',{name:'Scarica riepilogo CSV'}).click();
    assert.equal((await report).suggestedFilename(),'EVENTLY-markets.csv');
    await page.setViewportSize({width:390,height:844});
    for(const view of Object.values({'a':'Acquisizione & Crescita','b':'Fidelizzazione','c':'Comportamenti & Format','d':'Mercati & Community'})) {
      await button(view).click();
      await section(view).waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,view);
    }
    assert.deepEqual(errors,[]);
    console.log('V2.3.2 Chromium: quattro viste, grafici, drill-down, filtri persistenti, CSV e layout mobile');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
