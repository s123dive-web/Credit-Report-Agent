// A small JSON Schema checker for the shapes used here, and the version of a schema sent to the providers.
export interface Schema {
  type: 'object' | 'array' | 'string' | 'number' | 'integer' | 'null' | ('string' | 'number' | 'null')[];
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: false | Schema;
  items?: Schema;
  enum?: readonly string[];
  maxLength?: number;
  maxItems?: number;
  maxProperties?: number;
  pattern?: string;
}

const typeOf = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

export function valid(schema: Schema, v: unknown): boolean {
  const type = typeOf(v);
  const wanted = Array.isArray(schema.type) ? schema.type : [schema.type];
  if (!wanted.some((w) => w === type || (w === 'integer' && Number.isInteger(v)))) return false;
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v === 'string') {
    return v.length <= (schema.maxLength ?? 1000) && (!schema.enum || schema.enum.includes(v))
      && (!schema.pattern || new RegExp(schema.pattern).test(v));
  }
  if (Array.isArray(v)) return v.length <= (schema.maxItems ?? 100) && v.every((x) => valid(schema.items!, x));
  if (type === 'object') {
    const o = v as Record<string, unknown>;
    const keys = Object.keys(o);
    const { properties = {}, required = [], additionalProperties } = schema;
    return keys.length <= (schema.maxProperties ?? 100) && required.every((k) => k in o)
      && keys.every((k) => (Object.hasOwn(properties, k) ? valid(properties[k]!, o[k])
        : !!additionalProperties && valid(additionalProperties, o[k])));
  }
  return true;
}

/** Providers accept the shape but not every limit, so limits are left out here and checked on the reply. */
export function forProvider(schema: Schema): Record<string, unknown> {
  const { maxLength: _a, maxItems: _b, maxProperties: _c, pattern: _d, properties, items, ...rest } = schema;
  void [_a, _b, _c, _d];
  return {
    ...rest,
    ...(properties ? { properties: Object.fromEntries(Object.entries(properties).map(([k, s]) => [k, forProvider(s)])) } : {}),
    ...(items ? { items: forProvider(items) } : {}),
  };
}
