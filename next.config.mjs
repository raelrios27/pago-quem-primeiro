// O typecheck roda à parte (npm run typecheck); o build do Next não precisa repeti-lo.
export default {
  reactStrictMode: true,
  typescript: { ignoreBuildErrors: true },
};
