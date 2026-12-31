'use strict';
'require baseclass';
'require rpc';

document.head.append(E('style', {'type': 'text/css'},
`
/* one line per sensor where the themes break the rows of a table up */
.tr.temp-status-row {
	flex-wrap: nowrap;
}
.temp-status-row > .td {
	flex: 0 0 auto !important;
	white-space: nowrap;
}
.temp-status-row > .td:first-child {
	flex: 1 1 0 !important;
	white-space: normal;
}

.temp-status-temp-area {
	width: 100%;
	padding: 0 0 1em 0;
	display: flex;
	-webkit-align-items: flex-start;
	align-items: flex-start;
	-webkit-justify-content: left;
	justify-content: left;
	-webkit-flex-wrap: wrap;
	flex-wrap: wrap;
	-webkit-flex-direction: row;
	flex-direction: row;
}
.temp-status-list-item {
	display: flex;
	align-items: center;
	gap: .5em;
	width: 29em;
	max-width: 100%;
	box-sizing: border-box;
	margin: 0 4px 4px 0;
	padding: 4px;
	border: 1px solid rgba(128, 128, 128, .35);
	border-radius: 4px;
}
.temp-status-temp-value {
	flex: 0 0 5em;
}
.temp-status-sensor-name {
	min-width: 0;
	overflow-wrap: anywhere;
}
/* a full size button would double the height of a row */
.btn.temp-status-hide-item {
	min-width: 0;
	min-height: 0;
	height: auto;
	margin: 0;
	padding: 0 .5em;
	line-height: 1.5;
}
#temp-status-buttons-wrapper {
	display: flex;
	flex-wrap: wrap;
	gap: .5em;
	padding: 1em var(--section-inset, 0) 0;
	margin-bottom: 1em;
}
`));

return baseclass.extend({
	title          : _('Temperature'),

	viewName       : 'temp-status',

	tempHot        : 95,

	tempOverheat   : 105,

	sensorsData    : null,

	tempData       : null,

	sensorsPath    : [],

	hiddenItems    : new Set(),

	hiddenNum      : E('span', {}),

	tempTable      : E('table', { 'class': 'table' }),

	tempArea       : E('div', { 'class': 'temp-status-temp-area' }),

	tempView       : E('div', {}),

	viewType       : 'table',

	callSensors : rpc.declare({
		object: 'luci.temp-status',
		method: 'getSensors',
		expect: { '': {} },
	}),

	callTempData: rpc.declare({
		object: 'luci.temp-status',
		method: 'getTempData',
		params: [ 'tpaths' ],
		expect: { '': {} },
	}),

	formatTemp(mc) {
		return Number((mc / 1000).toFixed(1));
	},

	/* the reading, as one of the theme's labels when it is too high */
	tempNode(temp, hot, overheat) {
		if(temp === undefined || temp === null) {
			return '-';
		};

		return (temp >= hot || temp >= overheat) ?
			E('span', { 'class': 'label warning', 'title': (temp >= overheat) ? _('Overheat') : _('Hot') }, temp + ' °C') :
			temp + ' °C';
	},

	hideButton(path) {
		return E('button', {
			'class': 'btn cbi-button cbi-button-neutral temp-status-hide-item',
			'title': _('Hide'),
			'click': ev => { ev.preventDefault(); this.hideItem(path); },
		}, '×');
	},

	sortFunc(a, b) {
		return (a.number > b.number) ? 1 : (a.number < b.number) ? -1 : 0;
	},

	restoreSettingsFromLocalStorage() {
		let hiddenItems = localStorage.getItem(`luci-app-${this.viewName}-hiddenItems`);
		if(hiddenItems) {
			this.hiddenItems = new Set(hiddenItems.split(','));
		};
		let view = localStorage.getItem(`luci-app-${this.viewName}-view`);
		if(view) {
			this.viewType = view;
		};
	},

	saveSettingsToLocalStorage() {
		localStorage.setItem(
			`luci-app-${this.viewName}-hiddenItems`, Array.from(this.hiddenItems).join(','));
		localStorage.setItem(
			`luci-app-${this.viewName}-view`, this.viewType);
	},

	makeTempTableContent() {
		this.tempTable.innerHTML = '';
		this.tempTable.append(
				E('tr', { 'class': 'tr table-titles' }, [
					E('th', { 'class': 'th left', 'width': '33%' }, _('Sensor')),
					E('th', { 'class': 'th left' }, _('Temperature')),
					E('th', { 'class': 'th right', 'width': '1%' }, ' '),
				])
			);

		if(this.sensorsData && this.tempData) {
			for(let [k, v] of Object.entries(this.sensorsData)) {
				v.sort(this.sortFunc);

				for(let i of Object.values(v)) {
					let sensor = i.title || i.item;

					if(i.sources === undefined) {
						continue;
					};

					i.sources.sort(this.sortFunc);

					for(let j of i.sources) {
						if(this.hiddenItems.has(j.path)) {
							continue;
						};

						let temp = this.tempData[j.path];
						let name = (j.label !== undefined) ? sensor + " / " + j.label :
							(j.item !== undefined) ? sensor + " / " + j.item.replace(/_input$/, "") : sensor

						if(temp !== undefined && temp !== null) {
							temp = this.formatTemp(temp);
						};

						let tempHot       = NaN;
						let tempOverheat  = NaN;
						let tpoints       = j.tpoints;
						let tpointsString = '';

						if(tpoints) {
							for(let i of Object.values(tpoints)) {
								let t = this.formatTemp(i.temp);
								tpointsString += `&#10;${i.type}: ${t} °C`;

								if(i.type == 'max' || i.type == 'critical' || i.type == 'emergency') {
									if(!(tempOverheat <= t)) {
										tempOverheat = t;
									};
								}
								else if(i.type == 'hot') {
									tempHot = t;
								};
							};
						};

						if(isNaN(tempHot) && isNaN(tempOverheat)) {
							tempHot      = this.tempHot;
							tempOverheat = this.tempOverheat;
						};

						this.tempTable.append(
							E('tr', {
								'class'    : 'tr temp-status-row',
								'data-path': j.path ,
							}, [
								E('td', {
										'class'     : 'td left'
									},
									(tpointsString.length > 0) ?
									`<span style="cursor:help; border-bottom:1px dotted" data-tooltip="${tpointsString}">${name}</span>` :
									name
								),
								E('td', {
										'class'     : 'td left'
									},
									this.tempNode(temp, tempHot, tempOverheat)
								),
								E('td', {
										'class'     : 'td right',
										'title'     : _('Hide'),
									},
									this.hideButton(j.path),
								),
							])
						);
					};
				};
			};
		};

		if(this.tempTable.childNodes.length == 1) {
			this.tempTable.append(
				E('tr', { 'class': 'tr placeholder' },
					E('td', { 'class': 'td' },
						E('em', {}, _('No temperature sensors available'))
					)
				)
			);
		};

		return this.tempTable;
	},

	makeTempAreaContent() {
		this.tempArea.innerHTML = '';

		for(let [k, v] of Object.entries(this.sensorsData)) {
			v.sort(this.sortFunc);

			for(let i of Object.values(v)) {
				let sensor = i.title || i.item;

				if(i.sources === undefined) {
					continue;
				};

				i.sources.sort(this.sortFunc);

				for(let j of i.sources) {
					if(this.hiddenItems.has(j.path)) {
						continue;
					};

					let temp = this.tempData[j.path];
					let name = (j.label !== undefined) ? sensor + " / " + j.label :
						(j.item !== undefined) ? sensor + " / " + j.item.replace(/_input$/, "") : sensor

					if(temp !== undefined && temp !== null) {
						temp = this.formatTemp(temp);
					};

					let tempHot       = NaN;
					let tempOverheat  = NaN;
					let tpoints       = j.tpoints;
					let tpointsString = '';

					if(tpoints) {
						for(let i of Object.values(tpoints)) {
							let t = this.formatTemp(i.temp);
							tpointsString += `&#10;${i.type}: ${t} °C`;

							if(i.type == 'max' || i.type == 'critical' || i.type == 'emergency') {
								if(!(tempOverheat <= t)) {
									tempOverheat = t;
								};
							}
							else if(i.type == 'hot') {
								tempHot = t;
							};
						};
					};

					if(isNaN(tempHot) && isNaN(tempOverheat)) {
						tempHot      = this.tempHot;
						tempOverheat = this.tempOverheat;
					};

					this.tempArea.append(
						E('div', { 'class': 'temp-status-list-item' }, [
							this.hideButton(j.path),
							E('span', {
								'class': 'temp-status-temp-value',
							}, this.tempNode(temp, tempHot, tempOverheat)),
							E('span', {
								'class': 'temp-status-sensor-name'
							}, (tpointsString.length > 0) ?
								`<span style="cursor:help; border-bottom:1px dotted" data-tooltip="${tpointsString}">${name}</span>` :
								name
							),
						])
					);
				};
			};
		};

		if(this.tempArea.childNodes.length == 0) {
			this.tempArea.append(
				E('em', {}, _('No temperature sensors available'))
			);
		};

		return this.tempArea;
	},

	makeViewContent() {
		this.tempView.innerHTML = '';
		this.tempView.append((this.viewType == 'list') ? this.makeTempAreaContent() : this.makeTempTableContent());
		this.hiddenNum.textContent = this.hiddenItems.size;
		let unhide = document.getElementById('temp-status-unhide-all');
		if(unhide) {
			unhide.style.display = (this.hiddenItems.size > 0) ? 'inline-block' : 'none';
		};
	},

	hideItem(path) {
		this.hiddenItems.add(path);
		this.saveSettingsToLocalStorage();
		this.makeViewContent();
	},

	unhideAllItems() {
		this.hiddenItems.clear();
		this.saveSettingsToLocalStorage();
		this.makeViewContent();
	},

	switchView() {
		this.tempView.innerHTML = '';
		this.viewType = (this.viewType == 'list') ? 'table' : 'list'
		this.saveSettingsToLocalStorage();
		this.makeViewContent();
	},

	load() {
		this.restoreSettingsFromLocalStorage();
		if(this.sensorsData) {
			return (this.sensorsPath.length > 0) ?
				L.resolveDefault(this.callTempData(this.sensorsPath), null) :
					Promise.resolve(null);
		} else {
			return L.resolveDefault(this.callSensors(), null);
		};
	},

	render(data) {
		if(data) {
			if(!this.sensorsData) {
				this.sensorsData = data.sensors;
				this.sensorsPath = data.temp && new Array(...Object.keys(data.temp));
			};
			this.tempData = data.temp;
		};

		if(!this.sensorsData || !this.tempData) {
			return;
		};

		this.makeViewContent();

		return E('div', { 'class': 'cbi-section' }, [
			E('div', { 'id': 'temp-status-buttons-wrapper' }, [
				E('button', {
					'class': 'btn cbi-button cbi-button-neutral',
					'click': ev => { ev.preventDefault(); this.switchView(); },
				}, _('Switch view')),
				' ',
				E('button', {
					'id'   : 'temp-status-unhide-all',
					'class': 'btn cbi-button cbi-button-neutral',
					'style': `display:${(this.hiddenItems.size > 0) ? 'inline-block' : 'none'}`,
					'click': ev => { ev.preventDefault(); this.unhideAllItems(); },
				}, [
					_('Show hidden sensors'),
					' (',
					this.hiddenNum,
					')',
				])
			]),
			this.tempView,
		]);
	},
});
