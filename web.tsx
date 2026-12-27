import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { thingPage, UploadFileIcon } from "@earendil-works/pi-roam/v1/web";
import { SettingsKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { SETTINGS_READ, SettingsView } from "./settings-view.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, SettingsKind, {
		title: messages.message("kindTitle"),
		icon: UploadFileIcon,
		views: [],
		configuration: true,
		settings: { component: SettingsView, read: SETTINGS_READ },
	});
	self.contribute(Translations, messages.translations);
});
