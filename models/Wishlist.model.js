import mongoose from "mongoose";

const wishlistSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true, // the user must be signed in 
    unique: true,
  },
  products: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",// no unique or required id for the products
      // no unique so it will be added at one user wishlist and the other user no so, unique refers to the --> postion
    },
  ],
});

wishlistSchema.pre(/^find/,function (){
  this.populate("products");
});

export default mongoose.model("Wishlist", wishlistSchema);
// default this is the main thing that file gives us
/* 
2. It still wouldn’t stop duplicates inside one wishlist.
For arrays, MongoDB doesn’t check repeats inside the same document’s list. So the same product could still appear twice in one user’s wishlist.

Compare it with unique on the user field: there it works, because each wishlist has exactly one user, and we want one wishlist per user.

So how do we stop duplicates?
Not in the model, but when adding the product (in the controller, later). MongoDB has an operator called $addToSet that adds an item to an array only if it isn’t already there:
علشان تتعمل بعدين
*/