const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const origin = process.env.EVENTLY_URL || 'http://127.0.0.1:8053';

(async () => {
  const browser = await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE || undefined,args:['--no-sandbox']});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844}});
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    const request = page.request;
    const api = async (path,data) => {
      const response = data === undefined ? await request.get(origin+'/api'+path) : await request.post(origin+'/api'+path,{data});
      assert.ok(response.ok(),await response.text());
      return response.json();
    };
    assert.equal((await api('/events')).length,0,'Usare un database sintetico vuoto');
    const milano = await api('/v23/catalog/market',{name:'Milano'});
    const sicilia = await api('/v23/catalog/market',{name:'Sicilia'});
    const events = [];
    for (let i=1;i<=6;i++){
      const {id} = await api('/events',{name:'Evento Sintetico '+i,date:'2025-02-0'+i,participant_value_cents:i===1?0:2000});
      events.push(id);
      if(i<3) {
        const imported=await request.post(origin+'/api/events/'+id+'/import',{multipart:{status:'confirmed',file:{name:'sintetico.csv',mimeType:'text/csv',buffer:Buffer.from('Nome completo,Email\nNome Sintetico,sintetico@example.test\n')}}});
        assert.ok(imported.ok(),await imported.text());
      }
    }
    await page.goto(origin);
    await page.getByRole('button',{name:'Eventi',exact:true}).click();
    await page.getByText('Classifica eventi',{exact:true}).click();
    const classifier=page.locator('details').filter({has:page.getByText('Classifica eventi',{exact:true})});
    await classifier.getByLabel(/Evento Sintetico 1 ·/).check();
    await classifier.getByLabel('Mercato',{exact:true}).selectOption(String(milano.id));
    await classifier.getByLabel('Dati di presenza',{exact:true}).selectOption('complete');
    await classifier.getByRole('button',{name:'Anteprima classificazione'}).press('Enter');
    await classifier.getByRole('heading',{name:'Anteprima per 1 eventi'}).waitFor();
    await classifier.getByRole('button',{name:'Conferma classificazione'}).click();
    await classifier.getByRole('status').filter({hasText:'Classificazione aggiornata'}).waitFor();
    for(const [ids,market] of [[events.slice(1,2),sicilia.id],[events.slice(2),milano.id]]) {
      const {token} = await api('/v23/classification/preview',{event_ids:ids,assignment:{market_id:market,attendance_coverage:'complete'}});
      await api('/v23/classification/'+token+'/confirm',{});
    }
    await page.reload();
    await page.getByLabel('Mercato analizzato').selectOption({label:'Milano'});
    await page.getByRole('button',{name:'Community Insights',exact:true}).click();
    assert.equal(await page.getByLabel('Mercato analizzato').inputValue(),String(milano.id));
    await page.getByRole('button',{name:'Fidelizzazione',exact:true}).click();
    await page.getByRole('button',{name:'Approfondisci ritorni per evento e a giorni'}).click();
    const intelligence=page.locator('.v23-intelligence');
    await intelligence.getByRole('button',{name:'Fedeltà & Ritorni',exact:true}).click();
    await intelligence.getByRole('heading',{name:/1 \/ 1/}).waitFor();
    await intelligence.getByRole('button',{name:'Customer Journey',exact:true}).click();
    await intelligence.getByText('Milano → Sicilia',{exact:true}).waitFor();
    await intelligence.locator('.history-row').filter({hasText:'Milano → Sicilia'}).getByRole('button',{name:/Visualizza partecipanti/}).click();
    await page.getByRole('table').getByText('Nome Sintetico',{exact:true}).click();
    const profile=page.getByRole('dialog',{name:'Profilo partecipante'});
    await profile.getByRole('heading',{name:'Customer Journey'}).waitFor();
    await profile.getByText(/Seconda presenza/).waitFor();
    await profile.getByRole('button',{name:'Chiudi',exact:true}).click();
    await page.getByRole('button',{name:'Performance eventi',exact:true}).click();
    await page.getByLabel('Confronta per').selectOption('market');
    await page.getByLabel('Gruppo A').selectOption(String(milano.id));
    await page.getByLabel('Gruppo B').selectOption(String(sicilia.id));
    await page.getByText(/1 persone in comune/).waitFor();
    const download=page.waitForEvent('download');
    await page.getByRole('link',{name:'Scarica report geografico XLSX'}).click();
    assert.match((await download).suggestedFilename(),/geografica.*xlsx/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.getByRole('button',{name:'Community Insights',exact:true}).click();
    await intelligence.getByRole('button',{name:'Strategic Insights'}).click();
    await intelligence.getByRole('heading',{name:'Partecipanti Cross-Area'}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('V2.3 browser: classificazione, tastiera, mercato persistente, loyalty, percorso, CRM, confronto, report e mobile');
  } finally { await browser.close(); }
})().catch(error=>{ console.error(error); process.exitCode=1; });
