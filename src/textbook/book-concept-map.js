'use strict';

const BookConceptMap = (() => {
  const topics = {
    returns: {
      name: 'Returns and valuation', readings: [1, 2, 3, 4],
      concepts: ['holding-period', 'annual-return', 'present', 'money']
    },
    statistics: {
      name: 'Statistics and portfolio risk', readings: [5, 6, 7, 8, 9, 10, 11],
      concepts: ['variance', 'covariance', 'correlation', 'portfolio-risk']
    },
    economics: {
      name: 'Markets and economic policy', readings: [12, 13, 14, 15],
      concepts: ['perfect-competition', 'business-cycle', 'fiscal-policy', 'monetary-policy']
    },
    international: {
      name: 'Global trade and currencies', readings: [16, 17, 18, 19],
      concepts: ['comparative-advantage', 'exchange-rate', 'forward-premium']
    },
    companies: {
      name: 'Companies and governance', readings: [20, 21, 22, 26],
      concepts: ['lenders-and-shareholders', 'stakeholders', 'governance', 'business-model']
    },
    capital: {
      name: 'Capital allocation', readings: [23, 24, 25],
      concepts: ['working-capital', 'npv', 'irr', 'wacc']
    }
  };
  const readingLabels = [
    'Asset returns', 'Financial instruments', 'Return benchmarks', 'Time value of money',
    'Descriptive statistics', 'Probability distributions', 'Estimation and tests', 'Portfolio return and risk',
    'Simulation', 'Linear regression', 'Financial data science', 'Firms and markets', 'Business cycles',
    'Fiscal policy', 'Monetary policy', 'Geopolitics', 'International trade', 'FX markets',
    'Exchange rate calculations', 'Corporate issuers', 'Stakeholders and ESG', 'Corporate governance',
    'Working capital', 'Capital investments', 'Capital structure', 'Business models'
  ];
  const concepts = {
    'holding-period': {name: 'Holding-period return', page: 19,
      summary: 'The return over the period an asset is held, including the price change and any income it paid.'},
    'annual-return': {name: 'Annualized return', page: 22, aliases:['annualized returns','annual return'],
      summary: 'Expresses the return over a holding period as a one-year equivalent using compounding.'},
    present: {summary: 'The value today of a future payment, found by discounting it at the required rate.'},
    money: {summary: 'The internal rate of return on an investor’s cash flows. The amount and timing of contributions and withdrawals affect it.'},
    income: {summary: 'The portion of an investment’s return that comes from cash payments such as interest or dividends.'},
    dividends: {summary: 'Payments a company makes to its shareholders.'},
    yield: {summary: 'A dividend per share divided by the current share price. Valuation can use the expected dividend.'},
    variance: {name: 'Variance', page: 96,
      summary: 'Variance measures dispersion by averaging squared deviations from the mean.'},
    covariance: {name: 'Covariance', page: 192,
      summary: 'Covariance describes how two asset returns vary together. It equals their correlation multiplied by both returns’ standard deviations.'},
    correlation: {name: 'Correlation coefficient', page: 105,
      summary: 'Correlation measures the strength and direction of a linear relationship on a scale from −1 to +1.'},
    'portfolio-risk': {name: 'Portfolio risk', page: 191, aliases:['portfolio variance','variance of portfolio returns','standard deviation'],
      summary: 'Portfolio variance depends on asset weights, individual asset variances, and covariances between asset pairs.'},
    'perfect-competition': {name: 'Perfect competition', page: 289,
      summary: 'Many firms sell an identical product, entry barriers are low, and each firm takes the market price as given.'},
    'business-cycle': {name: 'Business cycle', page: 308,
      summary: 'Economic activity fluctuates through expansion, peak, contraction, and trough.'},
    'fiscal-policy': {name: 'Fiscal policy', page: 319,
      summary: 'Governments use spending and taxation to influence economic activity.'},
    'monetary-policy': {name: 'Monetary policy', page: 334,
      summary: 'Central banks influence monetary conditions through tools such as policy rates, market operations, and reserve requirements.'},
    'comparative-advantage': {name: 'Comparative advantage', page: 357,
      summary: 'A country has a comparative advantage in a good if it can produce that good at a lower opportunity cost.'},
    'exchange-rate': {name: 'Exchange rate', page: 369,
      summary: 'An exchange rate quotes the price of one currency in units of another.'},
    'forward-premium': {name: 'Forward premium or discount', page: 386,
      summary: 'The forward exchange rate can be above or below the spot rate. Their percentage difference gives the premium or discount for the quoted base currency.'},
    'lenders-and-shareholders': {name: 'Lenders and shareholders', page: 399,
      summary: 'Lenders have contractual claims to interest and principal payments. Shareholders have a residual claim after other obligations are met.'},
    stakeholders: {name: 'Stakeholders', page: 401,
      summary: 'Shareholders, lenders, employees, customers, and other groups can have different interests in how a company operates.'},
    governance: {name: 'Corporate governance', page: 410,
      summary: 'Corporate governance sets out the controls, responsibilities, and oversight that guide how a company is managed.'},
    'business-model': {name: 'Business model', page: 459,
      summary: 'A business model describes what a firm offers, whom it serves, how it delivers the offering, and how it earns a profit.'},
    'working-capital': {name: 'Working capital', page: 420,
      summary: 'Total working capital is current assets minus current liabilities. The operating measure focuses on operating assets and liabilities.'},
    npv: {summary: 'The sum of a project’s discounted cash inflows and outflows, including the initial investment.'},
    irr: {summary: 'The discount rate that makes the net present value of the cash flows equal to zero.'},
    wacc: {name: 'Weighted-average cost of capital', page: 443,
      summary: 'WACC blends a company’s cost of equity and after-tax cost of debt using their weights in its financing mix.'}
  };

  function conceptName(id) {
    return concepts[id].name || Study.passages[id].name;
  }

  function reference(id, pdfLink) {
    const page = concepts[id].page;
    return page ? pdfLink(null, 'Open source · PDF p. ' + page, '', page) :
      pdfLink(id, conceptName(id) + ' · ' + Study.pageLabel(id));
  }

  function conceptList(ids, pdfLink, formulaLinks) {
    if (!ids.length) return '';
    return '<h4>Key concepts</h4><ul class="book-map-concept-list" aria-label="Key concepts">' + ids.map(id => {
      const {summary,aliases,page}=concepts[id];
      const passage=Study.passages[id];
      const preferredPage=page || passage.page;
      return '<li><details name="topic-concepts"><summary>' + conceptName(id) + '</summary><p>' + summary + '</p>' +
        formulaLinks({title:conceptName(id),aliases,preferredPage,evidence:[{page:preferredPage}]}) +
        reference(id, pdfLink) + '</details></li>';
    }).join('') + '</ul>';
  }

  function disclosure(id, label, content, className = '') {
    return '<section id="' + id + '" class="book-map-disclosure" aria-label="' + label + '" aria-hidden="true" inert>' +
      '<div class="book-map-disclosure-body"><div class="book-map-inline-detail ' + className + '">' +
      content + '</div></div></section>';
  }

  function bookOneTopics(index, pdfLink, escapeHTML, formulaLinks) {
    const readings = new Map(index.groups.map(group => [Number(group.title.match(/^Reading (\d+)\b/)?.[1]),group]));
    return Object.entries(topics).map(([id, group]) => ({
      id, name:group.name, detail:conceptList(group.concepts,pdfLink,formulaLinks),
      readings:group.readings.map(number => {
        const reading = readings.get(number);
        return {number, badge:'R'+number, label:readingLabels[number-1], summary:Study.readingSummaries[number],
          detail:reading ? readingDetail(reading,group,pdfLink,escapeHTML,formulaLinks) : ''};
      })
    }));
  }

  function overview(mapTopics, escapeHTML) {
    const clusters = mapTopics.map(({id,name,detail,readings}) => {
      const nodes = readings.map(({number,badge,label,summary,detail}) => {
        const panel = 'map-reading-' + number;
        return '<li class="book-map-reading-node"><button type="button" class="book-map-reading" data-map-reading="' +
          number + '" data-reading-topic="' + id + '" aria-label="Reading ' + number + ': ' + escapeHTML(label) +
          '" aria-expanded="false" aria-controls="' + panel + '" aria-describedby="reading-summary-' + number + '"><small aria-hidden="true">' + escapeHTML(badge) +
          '</small><span aria-hidden="true">' + escapeHTML(label) + '</span><svg class="desk-icon" aria-hidden="true" focusable="false"><use href="#desk-i-disclosure"/></svg></button>' +
          '<p class="book-map-reading-summary" id="reading-summary-' + number + '">' + escapeHTML(summary) + '</p>' +
          disclosure(panel,'Selected reading',detail) + '</li>';
      });
      return '<section class="book-map-cluster"><h3><button type="button" class="book-map-topic" data-map-topic="' +
        id + '" aria-expanded="false" aria-controls="map-topic-' + id + '">' + escapeHTML(name) + '</button></h3>' +
        disclosure('map-topic-' + id,'Selected topic',detail,'book-map-topic-detail') +
        '<ul class="book-map-branch">' + nodes.join('') + '</ul></section>';
    });
    const columns = [0, 1].map(column => '<div class="book-map-column">' +
      clusters.filter((_,index)=>index%2 === column).join('') + '</div>');
    return '<div class="book-map-board">' +
      '<div class="book-map-nodes" role="group" aria-label="Book topics">' + columns.join('') + '</div></div>';
  }

  function updateSelection(root, {topic,reading}) {
    for (const control of root.querySelectorAll('[data-map-topic], [data-map-reading]')) {
      const isTopic = 'mapTopic' in control.dataset;
      const expanded = isTopic ? control.dataset.mapTopic === topic && !reading : Number(control.dataset.mapReading) === reading;
      if (isTopic) control.closest('.book-map-cluster').classList.toggle('is-selected',control.dataset.mapTopic === topic);
      else control.closest('.book-map-reading-node').classList.toggle('is-expanded',expanded);
      if (control.getAttribute('aria-expanded') === String(expanded)) continue;
      control.setAttribute('aria-expanded',String(expanded));
      const panel = root.querySelector('#'+control.getAttribute('aria-controls'));
      panel.setAttribute('aria-hidden',String(!expanded));
      panel.inert = !expanded;
    }
  }

  function readingDetail(reading, topic, pdfLink, escapeHTML, formulaLinks) {
    const ids = topic.concepts.filter(id => {
      const page = concepts[id].page || Study.passages[id].page;
      return page >= reading.page && page <= reading.end;
    });
    const modules = reading.sections.filter(section => /^Module \d+/i.test(section.name));
    return readingPanel(reading.title.replace(/^Reading \d+\s*/i,''),reading,reading.sections[0].id,conceptList(ids,pdfLink,formulaLinks),modules,pdfLink,escapeHTML);
  }

  function readingPanel(title, range, sectionId, conceptHTML, modules, pdfLink, escapeHTML) {
    return '<h4 class="book-map-reading-title">' + escapeHTML(title) + '</h4>' +
      '<div class="book-map-source">' + pdfLink(sectionId,'Open reading · pp. ' + range.page + '–' + range.end,'',range.page) + '</div>' +
      conceptHTML + (modules.length ? '<h4>Modules</h4><ul class="book-map-modules">' +
        modules.map(section=>'<li>'+pdfLink(section.id,section.name,'',section.page)+'</li>').join('') + '</ul>' : '');
  }

  function vocabulary() {
    return Object.entries(concepts).map(([id,concept])=>({
      id,name:conceptName(id),summary:concept.summary,page:concept.page || Study.passages[id].page
    }));
  }

  const bookTwoDigest = '8bff683160e660aa9eca5f71af39846f9e47ba3d1957ea4dc4879658ffea25d9';
  const bookTwoTopics = [
    ['Financial statements and cash flows', [
      [27,'Financial reporting','Use the statements, disclosures and audit report to understand what a company reports.','financial reporting'],
      [28,'Income and earnings','Trace how revenue, expenses and unusual items affect earnings per share.','Revenue Recognition'],
      [29,'Balance sheets','Read assets and liabilities in context and compare balance sheets on a common-size basis.','goodwill'],
      [30,'Cash flow classification','Reconcile earnings to operating cash flow and distinguish investing from financing flows.','cash flow statement'],
      [31,'Free cash flow','Use cash flow statements to assess the cash available to the firm and its shareholders.','free cash flow to the firm']]],
    ['Assets, liabilities and taxes', [
      [32,'Inventory measurement','Trace the effects of inventory methods and changing prices through the financial statements.','Inventory Measurement'],
      [33,'Long-lived assets','Assess how acquisition, impairment and disposal affect asset values and earnings.','intangible assets'],
      [34,'Leases and compensation','Read lease and compensation disclosures to identify obligations and their effects on equity.','Leases'],
      [35,'Income taxes','Reconcile accounting profit with taxable income and interpret deferred taxes.','deferred tax liabilities']]],
    ['Reporting quality and analysis', [
      [36,'Reporting quality','Examine accounting choices, estimates and warning signs in reported results.','non-gaap measures'],
      [37,'Financial ratios','Use ratios and DuPont analysis to explain differences in performance.','profitability ratios'],
      [38,'Statement modeling','Connect assumptions in a company model to projected financial statements.','Financial Statement Modeling']]],
    ['Equity ownership and markets', [
      [39,'Equity instruments','Compare public and private equity investments and the claims they give investors.','equity instrument'],
      [40,'Shareholder rights','Compare voting rights across share classes and jurisdictions.','Rights of Equity Shareholders'],
      [41,'Issuance and trading','Follow shares from issuance to exchange trading and examine measures of market liquidity.','Equity Markets and Exchanges'],
      [42,'Sources of equity returns','Trace how dividends, splits, repurchases and price changes affect a shareholder’s return.','total return']]],
    ['Equity valuation', [
      [43,'Measures of value','Distinguish market price, book value and an estimate of intrinsic value.','intrinsic value'],
      [44,'Discounted cash flow','Value equity from expected future cash flows and examine the role of growth assumptions.','FCFE'],
      [45,'Relative valuation','Use peer groups and price or enterprise value multiples to compare valuations.','method of comparables'],
      [46,'Forecasting for valuation','Build financial statement forecasts that reflect the company’s revenue and cost drivers.','revenue modeling']]],
    ['Industry, company and risk analysis', [
      [47,'Industry competition','Use competitive forces and the external environment to assess an industry.','Industry Analysis Framework'],
      [48,'Company strategy','Connect a company’s competitive position with revenue, profitability and capital needs.','revenue drivers'],
      [49,'Equity research reports','Follow how an analyst presents company research and supports an investment conclusion.','company research report'],
      [50,'Equity risk models','Use market and factor models to connect equity risk with the required return.','capital asset pricing model']]]
  ];

  function extractedTopics(book, pdfLink, escapeHTML, formulaLinks) {
    const index = book.index;
    const glossary = BookIndex.vocabulary(index);
    const sectionNames = new Map(index.groups.flatMap(group => group.sections.map(section => [section.id, section.name])));
    function node(entry) {
      const concept = glossary.terms.get(entry.conceptKey);
      const meaning = concept ? BookIndex.meaning(index,concept.key,entry.sectionId) : {kind:'gap'};
      const pages = [...new Set(entry.evidence.map(anchor => anchor.page))];
      const uses = (concept?.uses || []).filter(source=>source.id!==entry.sectionId).map(({id,page})=>
        pdfLink(id,sectionNames.get(id)+' · PDF p. '+page,'',page));
      const relations = (concept?.relations || []).map(rel=>'<li>'+ConceptCorrelation.localRelationship(rel,
        glossary.terms.get(rel.from).term,glossary.terms.get(rel.to).term,pdfLink,escapeHTML)+'</li>');
      const name = concept?.scope ? entry.title+' ('+concept.scope+')' : entry.title;
      const local = meaning.kind==='gap' ? '<p>'+escapeHTML(entry.explanation)+'</p>' : '';
      return '<li><details name="topic-concepts"><summary>'+escapeHTML(name)+'</summary>'+local+
        ConceptCorrelation.definitionEvidence(meaning,pdfLink,escapeHTML)+
        pages.filter(page=>page!==meaning.page).map(page=>pdfLink(null,'PDF p. '+page,'',page)).join(' · ')+
        formulaLinks(entry)+
        (relations.length ? '<h4>Concept relationships</h4><ul aria-label="Concept relationships">'+relations.join('')+'</ul>' : '')+
        (uses.length ? '<p>Also used in '+uses.join(' · ')+'</p>' : '')+
        (concept ? '<p><button type="button" class="text-action" data-concept-record="'+escapeHTML(concept.key)+'">Open book-wide concept</button></p>' : '')+
        '</details></li>';
    }
    const list = entries => entries.length ? '<h4>Key concepts</h4><ul class="book-map-concept-list" aria-label="Key concepts">' +
      entries.map(node).join('') + '</ul>' : '';
    function ranked(group) {
      return NotebookEngine.seed(index,index.groups.indexOf(group)).sort((a,b) =>
        Number(b.tier === 'core') - Number(a.tier === 'core') || b.importance - a.importance || a.title.localeCompare(b.title));
    }
    function topic(id,name,readings) {
      const unique = new Map();
      for (const entry of [...readings.map(r=>r.entries[0]).filter(Boolean), ...readings.flatMap(r=>r.entries)]) {
        const key = entry.conceptKey || entry.title.toLowerCase();
        if (!unique.has(key)) unique.set(key,entry);
        if (unique.size === 5) break;
      }
      return {id,name,readings,detail:list([...unique.values()]) || '<p>No key concepts could be extracted from these pages.</p>'};
    }
    function row(number,label,summary,range,sectionId,entries,modules) {
      const title = (range.title || range.name).replace(/^Reading \d+\s*/i,'');
      return {number,badge:'R'+number,label,summary,entries,
        detail:readingPanel(title,range,sectionId,list(entries),modules,pdfLink,escapeHTML)};
    }
    if (book.digest === bookTwoDigest) {
      const byNumber = new Map(index.groups.map(group=>[Number(group.title.match(/^Reading (\d+)\b/)?.[1]),group]));
      if (bookTwoTopics.every(([,rows])=>rows.every(([n])=>byNumber.has(n)))) {
        return bookTwoTopics.map(([name,rows],i)=>topic('topic-'+i,name,rows.map(([number,label,summary,key])=>{
          const group = byNumber.get(number), entries = ranked(group);
          const preferred = entries.find(e=>e.title.toLowerCase()===key.toLowerCase());
          const picks = preferred ? [preferred,...entries.filter(e=>e!==preferred)] : entries;
          return row(number,label,summary,group,group.sections[0].id,picks.slice(0,4),group.sections.filter(s=>/^Module \d+/i.test(s.name)));
        })));
      }
    }
    // Some textbooks name each parent topic in the quiz bookmark after its readings.
    const numberedTopics = [], readingNumbers = new Set();
    let pending = [];
    for (const group of index.groups) {
      const reading = group.title.match(/^Reading (\d+)\s*[:–—-]?\s+(.+)/i);
      if (reading) {
        pending.push({number:Number(reading[1]), label:reading[2], group});
        readingNumbers.add(Number(reading[1]));
      }
      const quiz = group.title.match(/^Topic Quiz\s*:\s*(.+)/i);
      if (quiz && pending.length) {
        numberedTopics.push({name:quiz[1],rows:pending});
        pending = [];
      }
    }
    if (numberedTopics.length && !pending.length && readingNumbers.size === numberedTopics.reduce((n,t)=>n+t.rows.length,0)) {
      return numberedTopics.map(({name,rows},i)=>topic('topic-'+i,name,rows.map(({number,label,group})=>
        row(number,label,BookIndex.chapterSummary(index,group),group,group.sections[0].id,ranked(group).slice(0,4),
          group.sections.filter(s=>s.name!==group.title)))));
    }
    const groups = index.groups.filter(g=>!/^(?:opening pages|contents|learning outcome statements|topic quiz|formulas|index|references|bibliography)\b/i.test(g.title));
    const chapters = groups.length ? groups : index.groups;
    const flat = chapters.every(g=>g.sections.length===1);
    const allRows = [], clusters = [];
    let number = 0;
    for (const group of chapters) {
      const entries = ranked(group);
      const rows = group.sections.map(section=>{
        const picks = entries.filter(e=>e.sectionId===section.id || group.sections.length===1).slice(0,4);
        const summary = (group.sections.length===1 && BookIndex.chapterSummary(index,group)) ||
          (picks.length ? 'Explore ' + new Intl.ListFormat('en').format(picks.slice(0,3).map(e=>e.title)) + '.' :
            'Read ' + section.name + ' on PDF page ' + section.page + '.');
        return row(++number,section.name,summary,section,section.id,picks,[]);
      });
      if (flat) allRows.push(...rows);
      else clusters.push(topic('topic-'+clusters.length,group.title,rows));
    }
    return flat ? [topic('topic-0',book.title,allRows)] : clusters;
  }

  function render(book, pdfLink, escapeHTML, formulaLinks) {
    const mapTopics = book.digest === BookSource.digest ? bookOneTopics(book.index,pdfLink,escapeHTML,formulaLinks) :
      extractedTopics(book,pdfLink,escapeHTML,formulaLinks);
    return '<section class="panel book-map" aria-label="Book concept map"><header class="book-map-head"><h1>Book concept map</h1></header>' +
      overview(mapTopics,escapeHTML) + '</section>';
  }

  return {render,updateSelection,vocabulary};
})();
