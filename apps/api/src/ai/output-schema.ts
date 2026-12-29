import { z } from 'zod';

const kept = ['type', 'enum', 'const', 'required', 'description'];
/** Enforced when the runner validates the answer, not by the provider. */
const dropped = [
  '$schema',
  '$defs',
  'id',
  'title',
  'examples',
  'default',
  'format',
  'pattern',
  'minLength',
  'maxLength',
  'minItems',
  'maxItems',
  'uniqueItems',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
];
const handled = ['$ref', 'properties', 'additionalProperties', 'items', 'anyOf', 'oneOf'];
type Schema = Record<string, unknown>;
/**
 * JSON Schema that every provider accepts: structure only. Anything that would lose its structure
 * on the way (tuples, records, intersections, optional fields, unknown values) is an error.
 */
export function outputJsonSchema(output: z.ZodType): Schema {
  const root = z.toJSONSchema(output, { reused: 'inline', cycles: 'throw' }) as Schema;
  return structure(root, (root.$defs ?? {}) as Record<string, Schema>, 'answer');
}
function structure(source: Schema, definitions: Record<string, Schema>, path: string): Schema {
  const fail = (reason: string): never => {
    throw new Error(`Unsupported output schema at ${path}: ${reason}`);
  };
  let node = source;
  if (typeof node.$ref === 'string') {
    const target = definitions[node.$ref.replace('#/$defs/', '')] ?? fail(node.$ref);
    node = { ...target, ...node, $ref: undefined };
  }
  for (const key of Object.keys(node))
    if (![...kept, ...dropped, ...handled].includes(key)) fail(key);
  if (
    Array.isArray(node.type) &&
    ['object', 'array'].some((type) => (node.type as string[]).includes(type))
  )
    fail('a list or an object inside a type list');
  const result: Schema = Object.fromEntries(
    Object.entries(node).filter(([key]) => kept.includes(key)),
  );
  const options = (node.anyOf ?? node.oneOf) as Schema[] | undefined;
  if (options)
    result.anyOf = options.map((option, index) =>
      structure(option, definitions, `${path}|${index}`),
    );
  else if (!node.type) fail('a value without a type');
  if (node.type === 'object') {
    const properties = (node.properties ?? fail('an object without fields')) as Record<
      string,
      Schema
    >;
    if (node.additionalProperties !== false) fail('an object with unknown fields');
    const required = (node.required ?? []) as string[];
    result.required = required;
    result.additionalProperties = false;
    result.properties = Object.fromEntries(
      Object.entries(properties).map(([key, value]) => {
        if (!required.includes(key)) fail(`optional field ${key}`);
        return [key, structure(value, definitions, `${path}.${key}`)];
      }),
    );
  }
  if (node.type === 'array')
    result.items = structure(
      (node.items ?? fail('a list without a type')) as Schema,
      definitions,
      `${path}[]`,
    );
  return result;
}
