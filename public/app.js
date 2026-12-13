document.querySelectorAll(".composer textarea").forEach((textarea) => {
  const count = document.querySelector(".char-count");
  const update = () => { if (count) count.textContent = `${textarea.value.length} / 500`; };
  textarea.addEventListener("input", update);
  update();
});
document.querySelectorAll(".comment-focus").forEach((button) => {
  button.addEventListener("click", () => button.closest(".post-card").querySelector(".comment-form input")?.focus());
});
document.querySelectorAll(".post-image, .avatar").forEach((image) => {
  image.addEventListener("error", () => image.classList.add("image-error"), { once: true });
});
