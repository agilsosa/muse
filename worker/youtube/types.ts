export type Video = {
  id: string;
  title: string;
  channel: string;
  channelId: string | null;
  thumbnail: string | null;
  duration: string | null;
  publishedText?: string | null;
  viewCount?: string | null;
};

export type ChannelTab = "videos" | "live" | "playlists";
export type ChannelSort = "latest" | "popular" | "oldest";

export type ChannelHeader = {
  id: string;
  name: string;
  handle: string | null;
  subscribers: string | null;
  videoCount: string | null;
  description: string | null;
  thumbnail: string | null;
  banner: string | null;
  availableTabs: ChannelTab[];
  canSearch: boolean;
};

export type ChannelPlaylist = {
  id: string;
  title: string;
  thumbnail: string | null;
  videoCount: string | null;
};

export type ChannelPage = {
  channel: ChannelHeader;
  tab: ChannelTab;
  sort: ChannelSort;
  query: string | null;
  videos: Video[];
  playlists: ChannelPlaylist[];
  nextOffset: number | null;
};

export type VideoDetail = {
  video: Video;
  description: string | null;
  viewCount: string | null;
  publishedText: string | null;
  channelThumbnail: string | null;
  related: Video[];
};

export type RelatedVideosPage = {
  videos: Video[];
  nextPage: number | null;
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

export type SearchTypeFilter = "all" | "video" | "channel";
export type SearchDateFilter = "any" | "today" | "week" | "month" | "year";
export type SearchDurationFilter = "any" | "short" | "medium" | "long";
export type SearchSortFilter = "relevance" | "popularity";
export type SearchFeature =
  | "hd"
  | "4k"
  | "hdr"
  | "subtitles"
  | "live"
  | "cc"
  | "3d"
  | "360"
  | "vr180"
  | "location"
  | "purchased";

export type SearchFilters = {
  type: SearchTypeFilter;
  date: SearchDateFilter;
  duration: SearchDurationFilter;
  sort: SearchSortFilter;
  features: SearchFeature[];
};
