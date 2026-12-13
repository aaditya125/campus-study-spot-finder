export type Ratings = {
  noise: number;
  wifi: number;
  outlets: number;
  busy: number;
};

export type Review = Ratings & {
  id: string | number;
  author: string;
  comment: string;
  photo?: string | null;
  createdAt: string;
};

export type Spot = {
  id: string | number;
  name: string;
  address: string;
  description: string;
  lat: number;
  lng: number;
  image: string;
  ratings: Ratings;
  rating: number;
  reviewCount: number;
  reviews: Review[];
  isLocal?: boolean;
};
