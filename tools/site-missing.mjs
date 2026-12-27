// 静态文件优先。只有未匹配的请求才进入这里，避免把短时缺件按成功资源缓存一年。
export default {
  fetch(_request, env) {
    return new Response(null, {
      status: 404,
      headers: {
        'Cache-Control': 'no-store',
        'X-LAU-Version': env.CF_VERSION_METADATA.id,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  },
};
