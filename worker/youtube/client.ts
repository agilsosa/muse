import { Innertube } from "youtubei.js/cf-worker";

let client: ReturnType<typeof Innertube.create> | undefined;

export function getClient() {
  return (client ??= Innertube.create({ retrieve_player: false }));
}
