/* Licensed to the public under the Apache License 2.0. */

'use strict';
'require baseclass';

return baseclass.extend({
	title: _('Thermal'),

	rrdargs(graph, host, plugin, plugin_instance, dtype) {
		const name = graph.instanceTitle(plugin, plugin_instance);

		/* a cooling device records the level it is at, not a temperature */
		if (/^cooling_device/.test(plugin_instance))
			return {
				title: "%H: Cooling level of " + name,
				y_min: "0",
				vlabel: "Level",
				number_format: "%3.0lf",
				data: {
					types: [ "gauge" ],
					options: {
						gauge: {
							color: "0000ff",
							title: "Level"
						}
					}
				}
			};

		return {
			title: "%H: Temperature of " + name,
			alt_autoscale: true,
			vlabel: "Celsius",
			number_format: "%3.1lf%s",
			data: {
				types: [ "temperature" ],
				options: {
					temperature: {
						color: "ff0000",
						title: "Temperature",
						noarea: true
					}
				}
			}
		};
	}
});
