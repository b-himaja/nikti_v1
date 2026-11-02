//! Stage 2B item 5: the Knowledge Repository browser's Recipes list
//! (Validation/Analysis ruleset listing already has its own test files
//! from items 3/4 — this is the one genuinely new command item 5 needs).

#[cfg(test)]
mod tests {
    use uuid::Uuid;

    use crate::commands;
    use crate::repositories::knowledge_repository::testing::InMemoryKnowledgeRepository;
    use crate::repositories::KnowledgeRepository;
    use crate::types::{DatasetBinding, Recipe, RecipeStep, RecipeVersion, TransformationOperation};

    #[tokio::test]
    async fn list_recipes_returns_every_real_stored_recipe() {
        let repo = InMemoryKnowledgeRepository::new();
        let step = RecipeStep::new(0, true, vec!["primary_dataset".to_string()], Some("primary_output".to_string()), TransformationOperation::DropColumns { columns: vec!["amount".to_string()] });
        let binding = DatasetBinding { binding_name: "primary_dataset".to_string(), binding_role: "main_input".to_string(), required: true };
        let version = RecipeVersion::new(Uuid::new_v4(), "0.1.0".to_string(), 2_000, "tester".to_string(), "init".to_string(), vec![step], vec![binding], "hash".to_string());
        let recipe = Recipe::new(Uuid::new_v4(), "Drop amount".to_string(), Uuid::new_v4(), Uuid::new_v4(), 2_000, "tester".to_string(), vec![], String::new(), version);
        repo.store_recipe(recipe.clone()).await.unwrap();

        let recipes = commands::list_recipes(&repo).await.unwrap();

        assert_eq!(recipes.len(), 1);
        assert_eq!(recipes[0].recipe_id, recipe.id());
        assert_eq!(recipes[0].name, "Drop amount");

        let versions = commands::list_recipe_versions(&repo, recipe.id()).await.unwrap();
        assert_eq!(versions.len(), 1);
        assert_eq!(versions[0].step_count, 1);
    }

    #[tokio::test]
    async fn list_recipes_is_empty_when_none_exist_never_fabricated() {
        let repo = InMemoryKnowledgeRepository::new();
        let recipes = commands::list_recipes(&repo).await.unwrap();
        assert!(recipes.is_empty());
    }
}
