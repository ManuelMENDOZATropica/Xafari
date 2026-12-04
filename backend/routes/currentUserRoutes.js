// /user = alias del usuario del token
const express = require("express");
const userController = require("../controllers/userController");
const guardianService = require("../services/guardianService");
const { validateRequest, asyncHandler } = require("../middleware/validateRequest");
const { updateProfileValidation, changePasswordValidation } = require("../validation/user.validation");

const router = express.Router();

router.get("/", asyncHandler(userController.getCurrentUser));
router.put("/", updateProfileValidation, validateRequest, asyncHandler(userController.updateProfile));
router.put("/password", changePasswordValidation, validateRequest, asyncHandler(userController.changePassword));
router.delete("/", asyncHandler(userController.deleteUser));
// Estado de los 10 Guardianes (modo xecreto|puntos). Ver CONTRATO-API §10.
router.get(
  "/guardianes",
  asyncHandler(async (req, res) => {
    res.status(200).json(await guardianService.estadoDeUsuario(req.user.id));
  })
);

module.exports = router;
