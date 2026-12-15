export type Video = {
  id: string;
  title: string;
  channel: string;
  channelId: string | null;
  thumbnail: string | null;
  duration: string | null;
};

export type Channel = {
  id: string;
  name: string;
  subscribers: string | null;
  thumbnail: string | null;
};

export type SearchPage = {
  videos: Video[];
  channels: Channel[];
  nextOffset: number | null;
};
