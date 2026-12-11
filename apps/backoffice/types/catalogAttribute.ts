export type CatalogAttributeModalResult =
  | { kind: 'attribute', attributeId: number, valueId?: number }
  | { kind: 'value', attributeId: number, valueId: number }
