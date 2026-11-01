//! Stage 2B item 5: the Knowledge Repository browser's Recipes list
//! (Validation/Analysis ruleset listing already has its own test files
//! from items 3/4 — this is the one genuinely new command item 5 needs).

#[cfg(test)]
mod tests {
    use uuid::Uuid;

    use crate::commands;
    use crate::repositories::knowledge_repository::testing::InMemoryKnowledgeRepository;
    use crate::repositories::KnowledgeRepository;
    use crate::types::{Recipe, TransformationOperation};

    #[tokio::test]
    async fn list_recipes_returns_every_real_stored_recipe() {
        let repo = InMemoryKnowledgeRepository::new();
        let recipe = Recipe::new(Uuid::new_v4(), "Drop amount".to_string(), vec![TransformationOperation::DropColumns { columns: vec!["amount".to_string()] }], Uuid::new_v4(), 2_000);
        repo.insert_recipe(recipe.clone()).await.unwrap();

        let recipes = commands::list_recipes(&repo).await.unwrap();

        assert_eq!(recipes.len(), 1);
        assert_eq!(recipes[0].id(), recipe.id());
        assert_eq!(recipes[0].name(), "Drop amount");
        assert_eq!(recipes[0].steps().len(), 1);
    }

    #[tokio::test]
    async fn list_recipes_is_empty_when_none_exist_never_fabricated() {
        let repo = InMemoryKnowledgeRepository::new();
        let recipes = commands::list_recipes(&repo).await.unwrap();
        assert!(recipes.is_empty());
    }
}
