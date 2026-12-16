import { registerDecorator } from 'class-validator';

// Attach to an existing field: no synthetic property can be supplied by clients.
export function AtLeastOneOf(fields: string[]): PropertyDecorator {
  return (target, propertyName) =>
    registerDecorator({
      name: 'atLeastOneOf',
      target: target.constructor,
      propertyName: String(propertyName),
      options: {
        message: `At least one of ${fields.join(', ')} must be provided`,
      },
      validator: {
        validate: (_value: unknown, args) =>
          fields.some((field) => {
            const value: unknown = (args?.object as Record<string, unknown>)[
              field
            ];
            return value !== undefined && value !== null;
          }),
      },
    });
}
