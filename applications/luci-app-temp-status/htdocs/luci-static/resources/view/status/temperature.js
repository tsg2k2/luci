'use strict';
'require poll';
'require rpc';
'require view';
'require ui';
'require tools.chart as chart';

return view.extend({
	tempHot       : 95,

	tempOverheat  : 105,

	pollInterval  : 3,

	/* ten minutes of samples */
	tempBufferSize: 200,

	sensorsData   : null,

	sensorsPath   : [],

	tempSources   : {},

	callSensors   : rpc.declare({
		object: 'luci.temp-status',
		method: 'getSensors',
		expect: { '': {} },
	}),

	callTempData  : rpc.declare({
		object: 'luci.temp-status',
		method: 'getTempData',
		params: [ 'tpaths' ],
		expect: { '': {} },
	}),

	formatTemp(mc) {
		return Number((mc / 1000).toFixed(1));
	},

	sortFunc(a, b) {
		return (a.number > b.number) ? 1 : (a.number < b.number) ? -1 : 0;
	},

	getSensorsData() {
		return this.callSensors().then(data => {
			if(data) {
				this.sensorsData = data.sensors;
				this.sensorsPath = new Array(...Object.keys(data.temp));
				let tempData     = data.temp;
				if(this.sensorsData && tempData) {
					for(let e of Object.values(this.sensorsData)) {
						e.sort(this.sortFunc);

						for(let i of Object.values(e)) {
							let sensor = i.title || i.item;

							if(i.sources === undefined) {
								continue;
							};

							i.sources.sort(this.sortFunc);

							for(let j of i.sources) {
								let path = j.path;
								let temp = tempData[path];
								let name = (j.label !== undefined) ? sensor + " / " + j.label :
									(j.item !== undefined) ? sensor + " / " + j.item.replace(/_input$/, "") : sensor

								if(temp !== undefined && temp !== null) {
									temp = this.formatTemp(temp);
								};

								let temp_hot      = NaN;
								let temp_overheat = NaN;
								let tpoints       = j.tpoints;

								if(tpoints) {
									for(let i of Object.values(tpoints)) {
										let t = this.formatTemp(i.temp);
										if(i.type === 'max' || i.type === 'critical' || i.type === 'emergency') {
											if(!(temp_overheat <= t)) {
												temp_overheat = t;
											};
										}
										else if(i.type === 'hot') {
											temp_hot = t;
										};
									};
								};

								if(isNaN(temp_hot) && isNaN(temp_overheat)) {
									temp_hot      = this.tempHot;
									temp_overheat = this.tempOverheat;
								};

								if(!(path in this.tempSources)) {
									this.tempSources[path] = {
										name,
										path,
										temp: [ (temp == null) ? NaN : temp ],
										temp_hot,
										temp_overheat,
										tpoints,
									};
								};
							};
						};
					};
				};
			};
			return this.tempSources;
		});
	},

	getTempData() {
		return this.callTempData(this.sensorsPath).then(data => {
			if(data) {
				let tempData = data.temp;
				if(this.sensorsData && tempData) {
					for(let [path, temp] of Object.entries(tempData)) {
						if(path in this.tempSources) {
							if(temp !== undefined && temp !== null) {
								temp = this.formatTemp(temp);
							};
							let temp_array = this.tempSources[path].temp;
							temp_array.push((temp == null) ? NaN : temp);
							if(temp_array.length > this.tempBufferSize) {
								temp_array.shift();
							};
						};
					};
				};
			};
			return this.tempSources;
		});
	},

	/* the samples end now; the time before the page was opened has none */
	makeChart(source) {
		const rows = source.temp.map(v => [ v ]);

		while(rows.length < this.tempBufferSize) {
			rows.unshift([ NaN ]);
		};

		/* some room around the readings, or their last digit fills the chart */
		const known = source.temp.filter(v => !isNaN(v));

		return {
			min   : known.length ? Math.min(...known) - 3 : null,
			max   : known.length ? Math.max(...known) + 3 : null,
			title : source.name,
			label : '°C',
			start : Math.round(Date.now() / 1000) - (rows.length - 1) * this.pollInterval,
			step  : this.pollInterval,
			rows,
			tight : true,
			format: '%.1lf °C',
			series: [ { title: _('Temperature'), color: '147aff', line: 0, value: 0, area: true } ],
			limits: [
				{ title: _('Hot'), color: 'ffa500', value: source.temp_hot },
				{ title: _('Overheat'), color: 'ff0000', value: source.temp_overheat },
			].filter(l => !isNaN(l.value)),
		};
	},

	drawChart(tab) {
		const node = tab.firstElementChild;
		const next = chart.render(this.makeChart(this.tempSources[tab.getAttribute('data-tab')]), chart.width(tab), node);

		tab.replaceChild(next, node);
	},

	drawActive(tabs) {
		for(let tab of tabs.childNodes) {
			if(tab.getAttribute('data-tab-active') === 'true') {
				this.drawChart(tab);
			};
		};
	},

	load() {
		return this.getSensorsData();
	},

	render(tsources) {
		let map = E('div', { 'class': 'cbi-map', 'id': 'map' });

		if(!tsources || Object.keys(tsources).length == 0) {
			map.append(E('div', { 'class': 'cbi-section' },
				E('div', { 'class': 'cbi-section-node' },
					E('div', { 'class': 'cbi-value' },
						E('em', {}, _('No temperature sensors available'))
					)
				)
			));
		} else {
			let tabs = E('div');
			map.append(tabs);

			for(let source of Object.values(tsources)) {
				if(!source.name || !source.path) {
					continue;
				};

				tabs.append(E('div', {
					'class'         : 'cbi-section',
					'data-tab'      : source.path,
					'data-tab-title': source.name,
					'cbi-tab-active': ev => this.drawChart(ev.target),
				}, [
					E('div'),
					source.tpoints ? E('table', { 'class': 'table' },
						Object.values(source.tpoints).map(p => E('tr', { 'class': 'tr' }, [
							E('td', { 'class': 'td left' }, [ p.type ]),
							E('td', { 'class': 'td left' }, this.formatTemp(p.temp) + ' °C'),
						]))
					) : '',
				]));
			};

			ui.tabs.initTabGroup(tabs.childNodes);
			window.requestAnimationFrame(() => this.drawActive(tabs));
			window.addEventListener('resize', () => this.drawActive(tabs));
			poll.add(() => this.getTempData().then(() => this.drawActive(tabs)), this.pollInterval);
		};

		return E([], [
			E('h2', _('Temperature')),
			E('div', { 'class': 'cbi-map-descr' }, _('This page displays the temperature sensors data.')),
			map,
		]);
	},

	handleSaveApply: null,
	handleSave     : null,
	handleReset    : null,
});
