export interface Settings {
  /** Music server base URL, always ending with "/" */
  base: string;
  key: string;
}

/** One entry of an nginx `autoindex_format json` listing */
export interface Entry {
  name: string;
  type: 'file' | 'directory' | 'other';
  mtime: string;
  size?: number;
}

/** A folder listing split into what the app cares about */
export interface Listing {
  dirs: string[];
  tracks: string[];
  /** File name of the folder's cover image, if any */
  cover: string | null;
  /** Number of files that are neither audio nor images */
  other: number;
}

export interface Track {
  /** Folder names from the music root to the track's folder */
  path: string[];
  /** File name */
  name: string;
  /** Cover image file name in the same folder, if any */
  cover: string | null;
}
