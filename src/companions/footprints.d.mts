export interface FollowerFootprint {
    slug: 'digger' | 'grabber' | 'tractor' | 'paddleboat' | 'flyer' | 'rover';
    radius: number;
    reach: number;
    sight: number;
}

export const FOLLOWERS: readonly FollowerFootprint[];
