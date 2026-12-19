export function hasExpectedRecipeKeys(table) {
  const keys = table?.KeySchema || [];
  const attributes = table?.AttributeDefinitions || [];
  return keys.length === 2 &&
    [['HASH', 'userId'], ['RANGE', 'recipeId']].every(([type, name]) =>
      keys.some(key => key.KeyType === type && key.AttributeName === name) &&
      attributes.some(attribute => attribute.AttributeName === name && attribute.AttributeType === 'S'));
}
