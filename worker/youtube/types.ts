export type Video = {
  id: string;
  title: string;
  channel: string;
  channelId: string | null;
  thumbnail: string | null;
  duration: string | null;
};

export type VideoDetail = {
  video: Video;
  description: string | null;
  viewCount: string | null;
  publishedText: string | null;
  channelThumbnail: string | null;
  related: Video[];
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
