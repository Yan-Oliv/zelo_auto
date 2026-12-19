import { handleInstagramFeed, type InstagramFeedEnv } from './_instagram-feed'

export const onRequestGet: PagesFunction<InstagramFeedEnv> = async ({ env, request, waitUntil }) =>
  handleInstagramFeed(env, request.signal, (task) => waitUntil(task))
