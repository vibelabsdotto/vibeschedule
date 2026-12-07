const HOUR = 60 * 60 * 1000;

// Requests per hour on the routes from throttled.route.ts. Creating posts
// counts per workspace and has to fit a batch of a few hundred, e.g. moving
// posts to other channels creates each one again. Login and the clipper
// application count per IP and stay low against password guessing and spam.
export const THROTTLE = {
  posts: { limit: 1000, ttl: HOUR },
  login: { limit: 30, ttl: HOUR },
  application: { limit: 5, ttl: HOUR },
};

// every throttled route without its own @Throttle gets the post limit
export const throttlerOptions = { throttlers: [THROTTLE.posts] };
