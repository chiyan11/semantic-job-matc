/** 仅用于联调的 hash 占位模型，不能当作真实语义匹配效果展示。 */
export function isPlaceholderEmbeddingModel(modelVersion: string) {
  return modelVersion.trim().toLowerCase().startsWith('hash')
}
