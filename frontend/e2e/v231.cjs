const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

const origin = process.env.EVENTLY_URL || 'http://127.0.0.1:8068';
const screenshots = process.env.EVENTLY_SCREENSHOTS;

(async () => {
  const browser = await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE || undefined,args:['--no-sandbox']});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:1000}});
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    const api = async (endpoint,data) => {
      const response = data === undefined ? await page.request.get(origin+'/api'+endpoint)
        : await page.request.post(origin+'/api'+endpoint,{data});
      assert.ok(response.ok(),await response.text());
      return response.json();
    };
    const screenshot=name=>screenshots && page.screenshot({path:path.join(screenshots,'dopo-'+name+'.png')});
    const nav=name=>page.getByRole('button',{name,exact:true});
    const community=()=>nav('Community Insights').click();
    const view=()=>page.locator('.analytics-view');
    const subgroup=name=>page.getByRole('navigation',{name:'Sottosezioni Community Insights'}).getByRole('button',{name,exact:true});
    assert.equal((await api('/events')).length,0,'Usare un database sintetico vuoto');
    const milano = await api('/v23/catalog/market',{name:'Milano'});
    const sicilia = await api('/v23/catalog/market',{name:'Sicilia'});
    const format = await api('/v23/catalog/format',{name:'Format sintetico'});
    const ids=[];
    const names=['Incontro sintetico','Secondo incontro sintetico','Evento storico A','Evento storico B','Evento storico C','Evento storico D'];
    for (const [index,name] of names.entries()) {
      const event=await api('/events',{name,date:'2025-02-0'+(index+1),location:'Locale sintetico',participant_value_cents:2000});
      ids.push(event.id);
      const response=await page.request.post(origin+'/api/events/'+event.id+'/import',{multipart:{
        status:'confirmed',file:{name:'sintetico.csv',mimeType:'text/csv',buffer:Buffer.from('Nome completo,Email\nNome Sintetico,sintetico@example.test\n')}
      }});
      assert.ok(response.ok(),await response.text());
    }
    await page.goto(origin);
    await community();
    await nav('Mercati & Community').press('Enter');
    await nav('Approfondisci Cross-Area').press('Enter');
    await view().getByText('6 eventi storici ancora da classificare',{exact:true}).waitFor();
    await screenshot('community');
    await view().getByRole('button',{name:'Classifica eventi',exact:true}).click();
    await page.getByText(/0 classificati per mercato/).waitFor();
    assert.equal(await page.locator('details').filter({has:page.getByText('Classifica eventi',{exact:true})}).evaluate(el=>el.open),true);
    const editor=page.getByRole('dialog',{name:'Evento'});
    const openEditor=async name=> {
      await page.locator('.event-card').filter({has:page.getByText(name,{exact:true})}).getByRole('button',{name:'Modifica',exact:true}).click();
      await editor.getByRole('heading',{name:'Modifica evento'}).waitFor();
    };
    await openEditor(names[0]);
    await screenshot('editor');
    for(const [index,market] of [[0,milano],[1,sicilia]]) {
      if(index)await openEditor(names[index]);
      await editor.getByLabel('Mercato operativo',{exact:true}).selectOption(String(market.id));
      await editor.getByLabel('Format',{exact:true}).selectOption(String(format.id));
      await editor.getByLabel('Completezza dati presenze',{exact:true}).selectOption('complete');
      if(index===0) await editor.getByRole('checkbox',{name:'Elenco iscritti completo'}).check();
      await editor.getByRole('button',{name:'Salva evento'}).click();
      await editor.waitFor({state:'hidden'});
      await openEditor(names[index]);
      assert.equal(await editor.getByLabel('Mercato operativo',{exact:true}).inputValue(),String(market.id));
      assert.equal(await editor.getByLabel('Format',{exact:true}).inputValue(),String(format.id));
      assert.equal(await editor.getByLabel('Luogo (testo)').inputValue(),'Locale sintetico');
      assert.equal(await editor.getByLabel('Completezza dati presenze',{exact:true}).inputValue(),'complete');
      assert.equal(await editor.getByRole('checkbox',{name:'Elenco iscritti completo'}).isChecked(),index===0);
      await editor.getByRole('button',{name:'Chiudi',exact:true}).click();
    }
    const classifier=page.locator('details').filter({has:page.getByText('Classifica eventi',{exact:true})});
    for (const name of names.slice(2)) await classifier.getByLabel(new RegExp(name+' ·')).check();
    await classifier.getByLabel('Mercato',{exact:true}).selectOption(String(milano.id));
    await classifier.getByLabel('Dati di presenza',{exact:true}).selectOption('complete');
    await classifier.getByRole('button',{name:'Anteprima classificazione'}).click();
    await classifier.getByRole('heading',{name:'Anteprima per 4 eventi'}).waitFor();
    await classifier.getByRole('button',{name:'Conferma classificazione'}).click();
    await page.getByText(/6 classificati per mercato/).waitFor();
    assert.equal((await api('/v23/overview')).people,1);
    assert.equal((await api('/v23/overview?market_id='+milano.id)).attendance,5);
    await community();
    await view().getByRole('button',{name:'Visualizza partecipanti (1)',exact:true}).first().waitFor();
    await page.getByLabel('Mercato analizzato').selectOption(String(milano.id));
    const start=page.getByLabel('Periodo dal',{exact:true});
    await start.fill('2025-02-01');
    await page.getByLabel('Periodo al',{exact:true}).fill('2025-02-06');
    for(const section of ['Panoramica Community','Geografia & Cross-Area','Customer Journey','Fedeltà & Ritorni','Strategic Insights']) {
      await subgroup(section).click();
      await view().getByRole('heading',{name:section,exact:true}).waitFor();
      assert.equal(await subgroup(section).getAttribute('aria-current'),'page');
      assert.equal(await page.getByLabel('Mercato analizzato').inputValue(),String(milano.id));
      assert.equal(await start.inputValue(),'2025-02-01');
      assert.equal(await page.locator('input[type=date]').count(),2);
      if(section==='Customer Journey') await view().getByText('Milano → Sicilia',{exact:true}).waitFor();
      if(section==='Fedeltà & Ritorni') await view().getByRole('heading',{name:/2 \/ 2/}).waitFor();
      if(section==='Strategic Insights') await view().getByRole('heading',{name:'Opportunità',exact:true}).waitFor();
    }
    await subgroup('Geografia & Cross-Area').click();
    await page.getByLabel('Periodo al',{exact:true}).fill('');
    await start.fill('2025-03-01');
    await view().getByText('I filtri attivi escludono le persone Cross-Area già rilevate.').waitFor();
    await nav('Ripristina filtri').click();
    assert.equal(await start.inputValue(),'');
    assert.equal(await page.getByLabel('Mercato analizzato').inputValue(),'');
    await nav('Performance eventi').click();
    await page.getByLabel('Confronta per').selectOption('market');
    await page.getByLabel('Gruppo A').selectOption(String(milano.id));
    await page.getByLabel('Gruppo B').selectOption(String(sicilia.id));
    await view().getByText(/1 persone in comune/).waitFor();
    await screenshot('confronto');
    await nav('Eventi').click();
    await openEditor(names[1]);
    await editor.getByLabel('Mercato operativo',{exact:true}).selectOption(String(milano.id));
    await editor.getByRole('button',{name:'Salva evento'}).click();
    await editor.waitFor({state:'hidden'});
    await community();
    await view().getByText('Nessuna persona ha presenze confermate in più mercati.',{exact:true}).waitFor();
    await page.setViewportSize({width:390,height:844});
    await community();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.deepEqual(errors,[]);
    console.log('V2.3.1 browser: editor Milano/Sicilia, storico massivo, persistenza, KPI, Cross-Area, 5 viste, filtri, confronto e mobile');
  } finally { await browser.close(); }
})().catch(error=>{ console.error(error); process.exitCode=1; });
