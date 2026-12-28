const nextConfig = {
  reactStrictMode: true,

  outputFileTracingIncludes: {
    "/api/chat": [
      "./indexes/*.json",
      "./indexes/*.gz"
    ]
  }
};

export default nextConfig;
