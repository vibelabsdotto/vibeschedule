// The channel filter of the list commands (app, user, clippers) as the query
// params of the API: `clippers=no` leaves out clipper channels, `only` keeps
// only those
export interface ChannelArgs {
  app?: string;
  user?: string;
  /** false with --no-clippers */
  clippers?: boolean;
  onlyClippers?: boolean;
}

export function channelQuery(
  argv: ChannelArgs,
  query = new URLSearchParams()
) {
  if (argv.onlyClippers && argv.clippers === false) {
    throw new Error('--only-clippers und --no-clippers schließen sich aus');
  }
  if (argv.app) query.set('app', argv.app);
  if (argv.user) query.set('user', argv.user);
  if (argv.onlyClippers) query.set('clippers', 'only');
  else if (argv.clippers === false) query.set('clippers', 'no');
  return query;
}
